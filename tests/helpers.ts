import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import { adminClient } from "@/lib/supabase/admin";
import type { Business, Service } from "@/types";
import type { Database } from "@/types/database";

export const admin = () => adminClient();
export const anon = () =>
  createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });

const ALL_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const everyDay = (open = "09:00", close = "17:00") => Object.fromEntries(ALL_DAYS.map((d) => [d, [{ open, close }]]));

export async function makeBusiness(patch: Partial<Business> = {}): Promise<Business> {
  const { data, error } = await admin()
    .from("businesses")
    .insert({
      name: "Test Co", slug: `test-${randomUUID().slice(0, 12)}`, timezone: "Australia/Sydney", email: "owner@test-co.test",
      business_hours: everyDay(), min_notice_minutes: 0, slot_interval_minutes: 60, ...patch,
    })
    .select().single();
  if (error) throw new Error(error.message);
  return data;
}
export async function makeService(businessId: string, patch: Partial<Service> = {}): Promise<Service> {
  const { data, error } = await admin().from("services")
    .insert({ business_id: businessId, name: `Service ${randomUUID().slice(0, 8)}`, estimated_duration: 60, ...patch }).select().single();
  if (error) throw new Error(error.message);
  return data;
}
export const PASSWORD = "correct-horse-battery-1";
export async function makeUser(businessId: string | null, role: "owner" | "staff" = "owner") {
  const email = `u-${randomUUID()}@example.test`;
  const { data, error } = await admin().auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  if (businessId) {
    const r = await admin().from("profiles").insert({ id: data.user.id, business_id: businessId, email, role, full_name: role });
    if (r.error) throw new Error(r.error.message);
  }
  const client = anon();
  const s = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (s.error) throw s.error;
  return { id: data.user.id, email, client };
}
export async function makeLead(businessId: string, patch: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await admin().from("leads").insert({
    business_id: businessId, customer_name: "Pat Doe", email: `pat-${randomUUID().slice(0, 8)}@example.test`, phone: "0400 111 222",
    description: "Leaking tap", idempotency_key: randomUUID(), ...patch,
  }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}
export async function makeConversation(businessId: string): Promise<string> {
  const { data, error } = await admin().from("conversations")
    .insert({ business_id: businessId, session_id: (randomUUID() + randomUUID()).replace(/-/g, "") }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}
/** Local wall-clock time n days from now as a UTC ISO string. */
export function at(days: number, time: string, zone = "Australia/Sydney") {
  const [h, m] = time.split(":").map(Number);
  return DateTime.now().setZone(zone).plus({ days }).set({ hour: h, minute: m, second: 0, millisecond: 0 }).toUTC().toISO()!;
}
export const dayIn = (days: number, zone = "Australia/Sydney") => DateTime.now().setZone(zone).plus({ days }).toISODate()!;

export async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}
