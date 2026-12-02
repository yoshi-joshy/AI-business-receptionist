import "server-only";
import { cache } from "react";
import { z } from "zod";
import { env } from "@/lib/env";
import { AppError, fromDb, notFound } from "@/lib/errors";
import { log } from "@/lib/logger";
import { adminClient } from "@/lib/supabase/admin";
import type { ServiceInput, SettingsInput } from "@/lib/validation";
import { nextOpenings } from "@/services/availability";
import type { Business, Db, Service } from "@/types";

export async function listActiveServices(db: Db, businessId: string): Promise<Service[]> {
  const { data, error } = await db.from("services").select("*").eq("business_id", businessId).eq("active", true).order("name");
  if (error) throw fromDb(error);
  return data;
}

export async function listServices(db: Db, businessId: string): Promise<Service[]> {
  const { data, error } = await db.from("services").select("*").eq("business_id", businessId).order("name");
  if (error) throw fromDb(error);
  return data;
}

export async function createService(db: Db, businessId: string, input: ServiceInput): Promise<Service> {
  const { data, error } = await db.from("services").insert({ ...input, business_id: businessId }).select().single();
  if (error?.code === "23505") throw new AppError("conflict", 409, "A service with that name already exists.");
  if (error) throw fromDb(error);
  return data;
}

export async function updateService(db: Db, businessId: string, id: string, input: Partial<ServiceInput>): Promise<Service> {
  const { data, error } = await db.from("services").update(input).eq("id", id).eq("business_id", businessId).select().maybeSingle();
  if (error?.code === "23505") throw new AppError("conflict", 409, "A service with that name already exists.");
  if (error) throw fromDb(error);
  if (!data) throw notFound("Service");
  return data;
}

export async function deleteService(db: Db, businessId: string, id: string) {
  const { data, error } = await db.from("services").delete().eq("id", id).eq("business_id", businessId).select("id");
  if (error?.code === "23503") throw new AppError("in_use", 409, "This service has appointments. Deactivate it instead.");
  if (error) throw fromDb(error);
  if (!data.length) throw notFound("Service");
}

export async function updateSettings(db: Db, businessId: string, input: SettingsInput): Promise<Business> {
  const { data, error } = await db.from("businesses").update(input).eq("id", businessId).select().maybeSingle();
  if (error) throw fromDb(error);
  if (!data) throw new AppError("forbidden", 403, "Only the owner can change settings.");
  return data;
}

/** Resolves the public business. Without a slug: DEFAULT_BUSINESS_SLUG, else the first business created. */
export const publicBusiness = cache(async (slug?: string): Promise<Business | null> => {
  const db = adminClient();
  const wanted = slug ?? env().DEFAULT_BUSINESS_SLUG;
  if (wanted) {
    if (!/^[a-z0-9-]{2,60}$/.test(wanted)) return null;
    const { data, error } = await db.from("businesses").select("*").eq("slug", wanted).maybeSingle();
    if (error) throw fromDb(error);
    return data;
  }
  // No default configured: the first business set up on this installation is the main one.
  const { data, error } = await db.from("businesses").select("*").order("created_at").order("id").limit(1).maybeSingle();
  if (error) throw fromDb(error);
  return data;
});

/** Active services for public pages, where there is no signed-in user. */
export const publicServices = (businessId: string) => listActiveServices(adminClient(), businessId);

/** Never blocks the home page: availability is a nicety there. */
export async function publicOpenings(business: Business, services: Service[]) {
  if (!services.length) return [];
  try {
    return await nextOpenings(adminClient(), business, Math.min(...services.map((s) => s.estimated_duration)));
  } catch (error) {
    log.error("home.openings_failed", { error });
    return [];
  }
}

export async function createBusinessForUser(db: Db, input: { business_name: string; full_name: string; timezone: string }) {
  const base = input.business_name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "business";
  for (let i = 0; i < 4; i++) {
    const slug = i === 0 && base.length >= 2 ? base : `${base}-${crypto.randomUUID().slice(0, 6)}`;
    const { data, error } = await db.rpc("create_business", {
      p_name: input.business_name, p_slug: slug, p_timezone: input.timezone, p_full_name: input.full_name,
    });
    if (!error) return { id: data, slug };
    if (error.code !== "23505") throw fromDb(error);
  }
  throw new AppError("conflict", 409, "Could not create the business. Try a different name.");
}

/** Owner-only (checked by the caller's session). Supabase Auth sends the invitation email. */
export async function inviteStaff(businessId: string, input: { email: string; full_name: string }) {
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(input.email, { redirectTo: `${env().NEXT_PUBLIC_APP_URL}/set-password` });
  if (error || !data.user) {
    if (error?.code === "email_exists" || error?.status === 422) throw new AppError("conflict", 409, "That email already has an account.");
    throw new AppError("invite_failed", 502, "The invitation could not be sent.", error?.message);
  }
  const { error: e2 } = await admin.from("profiles").insert({ id: data.user.id, business_id: businessId, email: input.email, full_name: input.full_name, role: "staff" });
  if (e2) {
    if (e2.code !== "23505") await admin.auth.admin.deleteUser(data.user.id);
    throw e2.code === "23505" ? new AppError("conflict", 409, "That email has already been invited.") : fromDb(e2);
  }
  return { id: data.user.id };
}

export async function listTeam(db: Db, businessId: string) {
  const { data, error } = await db.from("profiles").select("id, full_name, email, role").eq("business_id", businessId).order("created_at");
  if (error) throw fromDb(error);
  return data;
}

const stats = z.object({
  total: z.number(), new: z.number(), contacted: z.number(), qualified: z.number(), quoted: z.number(),
  converted: z.number(), lost: z.number(), upcoming: z.number(),
  daily: z.array(z.object({ date: z.string(), count: z.number() })),
});
export type Stats = z.infer<typeof stats>;

export async function dashboardStats(db: Db): Promise<Stats> {
  const { data, error } = await db.rpc("dashboard_stats");
  if (error) throw fromDb(error);
  return stats.parse(data);
}

/** Recent delivery problems, shown to owners in settings. */
export async function deliveryHealth(db: Db) {
  const { data, error } = await db
    .from("event_deliveries")
    .select("id, channel, status, attempts, last_error, created_at, outbox_events!inner(event_type)")
    .order("created_at", { ascending: false })
    .limit(15);
  if (error) throw fromDb(error);
  return data;
}
