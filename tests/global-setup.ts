import { execSync } from "node:child_process";
import pg from "pg";

/** Tests run against the local Supabase stack only; they refuse anything else. */
export default function setup(): () => Promise<void> {
  let raw: string;
  try {
    raw = execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error("Local Supabase is not running. Start it with: npm run db:start");
  }
  const s = JSON.parse(raw.slice(raw.indexOf("{"))) as Record<string, string>;
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(s.API_URL ?? "")) throw new Error("Refusing to run tests against a non-local database");
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: s.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: s.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: s.SERVICE_ROLE_KEY,
    TEST_DB_URL: s.DB_URL,
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    N8N_WEBHOOK_SECRET: "test-n8n-secret-0123456789abcdef",
    CRON_SECRET: "test-cron-secret-0123456789abcdef",
    // Never reach real services from tests.
    ANTHROPIC_API_KEY: "",
    ANTHROPIC_MODEL: "",
    RESEND_API_KEY: "",
    RESEND_FROM_EMAIL: "",
    N8N_WEBHOOK_URL: "",
    DEFAULT_BUSINESS_SLUG: "",
    TRUSTED_PROXY_COUNT: "1",
  });

  // Remove everything the tests created. Otherwise a running app would try to deliver their queued notifications.
  return async () => {
    const db = new pg.Client({ connectionString: s.DB_URL });
    await db.connect();
    await db.query(`delete from public.businesses b where b.slug ~ '^test-[0-9a-f-]{12}$' or exists (
      select 1 from public.profiles p where p.business_id = b.id and p.email like 'u-%@example.test')`);
    await db.query("delete from auth.users where email like 'u-%@example.test' or email like 'invite-%@example.test'");
    await db.query("delete from public.webhook_receipts; delete from public.rate_limits");
    await db.end();
  };
}
