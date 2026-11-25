"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { env } from "@/lib/env";
import { adminClient } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";
import { email, password } from "@/lib/validation";

export interface FormState {
  error?: string;
  message?: string;
}

/** Second layer on top of Supabase Auth's own limits; server actions all share one IP at Supabase. */
async function limited(action: string, account: string) {
  const h = await headers();
  const hops = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ip = hops[hops.length - Math.max(env().TRUSTED_PROXY_COUNT, 1)] ?? "unknown";
  const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);
  const db = adminClient();
  const results = await Promise.all([
    db.rpc("check_rate_limit", { p_key: `auth-ip:${action}:${hash(ip)}`, p_limit: 30, p_window_seconds: 900 }),
    db.rpc("check_rate_limit", { p_key: `auth-acct:${action}:${hash(account)}`, p_limit: 10, p_window_seconds: 900 }),
  ]);
  return results.some((r) => r.error || !r.data);
}
const LIMITED = { error: "Too many attempts. Please wait a few minutes and try again." };

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const e = email.safeParse(form.get("email"));
  const p = form.get("password");
  if (!e.success || typeof p !== "string" || !p) return { error: "Enter your email and password." };
  if (await limited("signin", e.data)) return LIMITED;
  const { error } = await (await userClient()).auth.signInWithPassword({ email: e.data, password: p });
  if (error) return { error: error.code === "email_not_confirmed" ? "Confirm your email first. Check your inbox for the link." : "Incorrect email or password." };
  redirect("/dashboard");
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const e = email.safeParse(form.get("email"));
  if (!e.success) return { error: "Enter a valid email address." };
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0]?.message };
  if (await limited("signup", e.data)) return LIMITED;
  const { data, error } = await (await userClient()).auth.signUp({ email: e.data, password: p.data });
  if (error && error.code === "weak_password") return { error: "Choose a stronger password." };
  if (error && error.code !== "user_already_exists") return { error: "Could not create the account. Please try again." };
  if (data.session) redirect("/onboarding"); // email confirmation disabled
  // Same message whether or not the address is registered.
  return { message: "Check your inbox for a link to confirm your email." };
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const e = email.safeParse(form.get("email"));
  if (!e.success) return { error: "Enter a valid email address." };
  if (await limited("reset", e.data)) return LIMITED;
  await (await userClient()).auth.resetPasswordForEmail(e.data);
  return { message: "If that address has an account, a reset link is on its way." };
}

export async function setPassword(_: FormState, form: FormData): Promise<FormState> {
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0]?.message };
  if (p.data !== form.get("confirm")) return { error: "The passwords do not match." };
  const { error } = await (await userClient()).auth.updateUser({ password: p.data });
  if (error) return { error: error.code === "same_password" ? "Choose a password you have not used here." : "Your link has expired. Request a new one." };
  redirect("/dashboard");
}
