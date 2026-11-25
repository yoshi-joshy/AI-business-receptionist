// Local only: makes a confirmed owner for the seeded business.
// Usage: npm run local:owner -- you@example.test your-password
import { createClient } from "@supabase/supabase-js";

const [email, password] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error("Refusing to run against a non-local Supabase project");
if (!email || !password || password.length < 10) throw new Error("Usage: npm run local:owner -- <email> <password of 10+ characters>");
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
if (error) throw error;
const { error: e2 } = await db.from("profiles").insert({ id: data.user.id, business_id: "00000000-0000-4000-8000-000000000001", email, full_name: "Local Owner", role: "owner" });
if (e2) throw e2;
console.log(`Created ${email} as owner of Harbour Home Services.`);
