import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { AppError, unauthorized } from "@/lib/errors";
import { log } from "@/lib/logger";

export const ok = <T>(data: T, status = 200) =>
  NextResponse.json({ ok: true, data }, { status, headers: { "Cache-Control": "no-store" } });

export function fail(error: unknown, context: Record<string, unknown> = {}) {
  if (error instanceof AppError) {
    if (error.status >= 500) log.error("api.error", { ...context, code: error.code, details: error.details });
    const details = error.status < 500 ? error.details : undefined;
    return NextResponse.json(
      { ok: false, error: { code: error.code, message: error.message, ...(details ? { details } : {}) } },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  log.error("api.unhandled", { ...context, error });
  return NextResponse.json({ ok: false, error: { code: "internal_error", message: "Something went wrong." } }, { status: 500 });
}

interface Options {
  /** Server-to-server routes authenticate with a secret instead of cookies. */
  skipOriginCheck?: boolean;
}

/** Wraps a handler with CSRF (origin) protection, error mapping and logging. */
export function route<C = unknown>(handler: (req: NextRequest, ctx: C) => Promise<Response>, opts: Options = {}) {
  return async (req: NextRequest, ctx: C): Promise<Response> => {
    try {
      if (!opts.skipOriginCheck && !["GET", "HEAD", "OPTIONS"].includes(req.method)) assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (e) {
      return fail(e, { method: req.method, path: req.nextUrl.pathname });
    }
  };
}

export function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const allowed = new Set([new URL(env().NEXT_PUBLIC_APP_URL).origin, req.nextUrl.origin]);
  // Browsers always send Origin on cross-site writes; requests without one are not browser-driven CSRF.
  if (origin ? !allowed.has(origin) : req.headers.get("sec-fetch-site") === "cross-site") {
    throw new AppError("bad_origin", 403, "Request origin is not allowed.");
  }
}

const MAX_BODY = 64 * 1024;

export async function body<T extends z.ZodType>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new AppError("unsupported_media_type", 415, "Send JSON.");
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY) throw new AppError("too_large", 413, "Request is too large.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError("invalid_json", 400, "Request body is not valid JSON.");
  }
  return check(schema, json);
}

export const query = <T extends z.ZodType>(req: NextRequest, schema: T): z.infer<T> =>
  check(schema, Object.fromEntries(req.nextUrl.searchParams));

export function check<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  throw new AppError("invalid_input", 422, issues[0]?.message ?? "Invalid input.", issues);
}

export async function idParam(ctx: { params: Promise<{ id: string }> }) {
  return check(z.guid(), (await ctx.params).id);
}

/** Constant-time comparison via fixed-length digests. */
export async function requireSecret(provided: string | null, expected: string | undefined) {
  if (!expected || !provided) throw unauthorized();
  const { createHash, timingSafeEqual } = await import("node:crypto");
  const h = (s: string) => createHash("sha256").update(s).digest();
  if (!timingSafeEqual(h(provided), h(expected))) throw unauthorized();
}
