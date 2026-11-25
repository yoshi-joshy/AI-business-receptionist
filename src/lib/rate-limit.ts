import "server-only";
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { AppError, fromDb } from "@/lib/errors";
import { adminClient } from "@/lib/supabase/admin";

/** Uses the hop added by the trusted proxy; values further left are client-controlled. */
export function clientIp(req: NextRequest): string {
  const hops = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const n = env().TRUSTED_PROXY_COUNT;
  return (n > 0 ? hops[hops.length - n] : undefined) ?? "unknown";
}

/** Shared across instances (stored in Postgres). Keys are hashed so raw IPs are never stored. */
export async function rateLimit(scope: string, id: string, limit: number, windowSeconds: number) {
  const key = `${scope}:${createHash("sha256").update(id).digest("hex").slice(0, 32)}`;
  const { data, error } = await adminClient().rpc("check_rate_limit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds });
  if (error) throw fromDb(error);
  if (!data) throw new AppError("rate_limited", 429, "Too many requests. Please wait a moment and try again.");
}
