import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { AppError, forbidden, unauthorized } from "@/lib/errors";
import type { Business, Db, Profile } from "@/types";
import { userClient } from "./server";

export interface Session {
  db: Db;
  profile: Profile;
  business: Business;
}

async function load(): Promise<{ userId: string | null; session: Session | null }> {
  const db = await userClient();
  // getUser() verifies the token with the auth server; getSession() would trust the cookie.
  const { data } = await db.auth.getUser();
  if (!data.user) return { userId: null, session: null };
  const { data: profile, error } = await db.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  if (error) throw new AppError("internal_error", 500, "Could not load your account.", error.message);
  if (!profile) return { userId: data.user.id, session: null };
  const { data: business, error: e2 } = await db.from("businesses").select("*").eq("id", profile.business_id).single();
  if (e2) throw new AppError("internal_error", 500, "Could not load your business.", e2.message);
  return { userId: data.user.id, session: { db, profile, business } };
}

/** For pages: redirects when not signed in or not onboarded. Deduplicated per request. */
export const pageSession = cache(async (): Promise<Session> => {
  const { userId, session } = await load();
  if (!userId) redirect("/login");
  if (!session) redirect("/onboarding");
  return session;
});

/** For API routes: throws 401/403. */
export async function apiSession(opts: { owner?: boolean } = {}): Promise<Session> {
  const { session } = await load();
  if (!session) throw unauthorized();
  if (opts.owner && session.profile.role !== "owner") throw forbidden();
  return session;
}
