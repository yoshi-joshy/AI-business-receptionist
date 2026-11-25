// Writes .env.local for the local Supabase stack. Refuses to overwrite an existing file.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env.local")) {
  console.error(".env.local already exists; not overwriting it.");
  process.exit(1);
}
const s = JSON.parse(execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const secret = () => randomBytes(24).toString("hex");
writeFileSync(".env.local", `NEXT_PUBLIC_SUPABASE_URL=${s.API_URL}
NEXT_PUBLIC_SUPABASE_ANON_KEY=${s.ANON_KEY}
SUPABASE_SERVICE_ROLE_KEY=${s.SERVICE_ROLE_KEY}
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-opus-5-5
RESEND_API_KEY=
RESEND_FROM_EMAIL=
N8N_WEBHOOK_URL=
N8N_WEBHOOK_SECRET=${secret()}
NEXT_PUBLIC_APP_URL=http://localhost:3000
DEFAULT_BUSINESS_SLUG=harbour-home-services
CRON_SECRET=${secret()}
TRUSTED_PROXY_COUNT=1
`);
console.log("Wrote .env.local. Add ANTHROPIC_API_KEY to enable the receptionist.");
