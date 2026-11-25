import "server-only";
import { z } from "zod";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const opt = <T extends z.ZodType>(s: T) => z.preprocess(blank, s.optional());

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  ANTHROPIC_API_KEY: opt(z.string()),
  ANTHROPIC_MODEL: z.preprocess(blank, z.string().default("claude-opus-5-5")),
  RESEND_API_KEY: opt(z.string()),
  RESEND_FROM_EMAIL: opt(z.string()),
  N8N_WEBHOOK_URL: opt(z.url()),
  N8N_WEBHOOK_SECRET: opt(z.string().min(24)),
  NEXT_PUBLIC_APP_URL: z.preprocess(blank, z.url().default("http://localhost:3000")),
  DEFAULT_BUSINESS_SLUG: opt(z.string()),
  CRON_SECRET: opt(z.string().min(24)),
  TRUSTED_PROXY_COUNT: z.preprocess(blank, z.coerce.number().int().min(0).max(5).default(1)),
});

export type Env = z.infer<typeof schema>;

/** Parsed on every call: cheap, and keeps tests and runtime configuration honest. */
export function env(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names only; never log values.
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))].join(", ");
    throw new Error(`Invalid or missing environment variables: ${names}`);
  }
  return parsed.data;
}
