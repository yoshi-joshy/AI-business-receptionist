# AI Business Receptionist

An AI receptionist and lead management platform for home services businesses. Customers chat on the website without an account. The receptionist answers from the business's real services, saves enquiries, checks real availability and books appointments. Owners and staff manage everything in a dashboard.

## Technology

Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Supabase (PostgreSQL, Auth), Anthropic Claude API, n8n, Resend, Zod, React Hook Form, Lucide, Vitest.

## How it fits together

```
Visitor -> /chat -> POST /api/chat -> Claude tool loop -> Postgres functions
                                                             | (same transaction)
Dashboard -> API routes (user JWT, RLS) ------------------> outbox -> n8n
                                                                   -> Resend
```

| Area | Where |
|---|---|
| Schema, RLS, atomic functions | `supabase/migrations` |
| AI loop, tools, prompt | `src/services/ai` |
| Chat sessions | `src/services/chat` |
| Leads, appointments, availability, business | `src/services/*` |
| Outbox, emails, follow-ups | `src/services/events`, `src/lib/resend`, `src/lib/n8n` |
| API routes | `src/app/api` |
| Importable n8n workflows | `n8n` |

Decisions worth knowing:

- **Booking rules live in Postgres.** `private.slot_problem` is used both to list slots and to book, so they cannot disagree. Bookings take a row lock, and the `appointments_no_overlap` exclusion constraint backs it up.
- **Requested times are held.** A `requested` appointment blocks its slot until it is confirmed or cancelled. Owners can switch to instant confirmation in Settings.
- **Duplicate enquiries:** one lead per conversation and service; also one per email + phone + service within 24 hours. Differing details from a repeat are kept as a note.
- **The model cannot invent contact details.** `create_lead` rejects a name, email or phone the customer did not type. Confirmation cards in the chat come from database results, not model text.
- **Notifications use a transactional outbox.** Email and n8n are retried separately (8 attempts, exponential backoff), so an outage in one cannot lose a lead or resend the other's message.
- **Extra tables and columns** beyond the original specification: `slug`, booking rules on `businesses`; `lead_notes`, `conversation_leads`, `outbox_events`, `event_deliveries`, `email_deliveries`, `webhook_receipts`, `rate_limits`.

## Prerequisites

Node.js 20.9+, Docker (for local Supabase), and accounts for Supabase, Anthropic, Resend and n8n for the parts you want live.

## Local setup

```bash
npm install
npm run db:start      # local Supabase on ports 553xx, applies migrations and seed
npm run env:local     # writes .env.local with local keys and generated secrets
npm run local:owner -- you@example.test a-password-of-10-chars
npm run dev
```

Add `ANTHROPIC_API_KEY` to `.env.local`, then open:

- `http://localhost:3000` and `/chat` for customers
- `http://localhost:3000/login` for the dashboard
- `http://127.0.0.1:55324` for emails sent by local Supabase Auth

If port 3000 is taken, run `npm run dev -- -p 3100` and set `NEXT_PUBLIC_APP_URL=http://localhost:3100`. Links in Auth emails use `auth.site_url` in `supabase/config.jsonc`, so change that too.

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | The only Supabase values the browser may see |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server only; bypasses RLS |
| `ANTHROPIC_API_KEY` | for chat | Without it chat returns a polite "not available" error |
| `ANTHROPIC_MODEL` | no | Defaults to `claude-opus-5-5` |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | for email | Otherwise emails are recorded as skipped |
| `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` | for n8n | Secret must be 24+ characters |
| `NEXT_PUBLIC_APP_URL` | production | Public origin; used for CSRF checks and email links |
| `DEFAULT_BUSINESS_SLUG` | no | Business shown at `/` and `/chat`. If blank, the first business created is used. Every business also has its own page at `/b/<slug>` |
| `CRON_SECRET` | no | 24+ characters; enables `GET /api/cron/outbox` |
| `TRUSTED_PROXY_COUNT` | no | Proxies that append to `X-Forwarded-For`. Default 1 (Vercel, one nginx). Set correctly, or rate limits can be bypassed or shared |

Never commit real values. `.env*` is ignored except `.env.example`.

## Supabase (hosted)

1. Create a project, then `npx supabase login` and `npx supabase link --project-ref <ref>`.
2. Apply migrations: `npx supabase db push --remote` (without `--remote` it targets the local database). The seed is local only and is not pushed.
3. Copy the project URL, anon/publishable key and service-role/secret key to your environment.

### Migrations

Add a file with `npx supabase migration new <name>`, test with `npm run db:reset`, then run `npm run db:types`. Do not edit migrations that have been pushed. New tables are unreachable from the API until you enable RLS and grant access.

### Authentication

In the Supabase dashboard:

1. **URL configuration:** set Site URL to your app origin.
2. **Email provider:** keep "Confirm email" on and set the minimum password length to 10.
3. **Email templates:** paste `supabase/templates/confirmation.html`, `invite.html` and `recovery.html`. They link to `/auth/confirm`; the default templates will not work.
4. **SMTP:** configure custom SMTP (Resend offers it). The built-in sender is heavily rate limited.

Owners sign up at `/signup` and create a business. Owners invite staff from Settings. Anyone can sign up and create their own business; to run a single private business, disable signups in Supabase after creating the owner (invitations still work).

| | Owner | Staff |
|---|---|---|
| Leads, notes, conversations, appointments | yes | yes |
| Services, settings, team, delivery log | yes | read services and settings |

## Claude

Set `ANTHROPIC_API_KEY`. Requests use adaptive thinking, at most 6 tool rounds per message, and prompt caching. On models that support it, server-side refusal fallback is enabled (`src/lib/anthropic/client.ts`). Limits per message: 12 a minute and 200 a day per address, 3000 a day per business, 60 per conversation.

## n8n

1. Create a **Header Auth** credential named `Receptionist webhook secret` with name `X-Webhook-Secret` and the value of `N8N_WEBHOOK_SECRET`.
2. Import `n8n/lead-follow-up.json` and `n8n/outbox-retry.json`. Select the credential and replace `YOUR-APP-URL` in the HTTP Request nodes.
3. Publish both. Set `N8N_WEBHOOK_URL` to the production webhook URL, ending in `/webhook/receptionist-events`.

Events sent: `lead.created`, `appointment.requested`, `appointment.confirmed`, `appointment.cancelled`. Each has a stable `event_id` (also in `X-Event-Id`); retries reuse it, and the workflow skips ones it has seen.

Calls accepted at `POST /api/webhooks/n8n` with the same header, each with a unique `event_id`:

```json
{ "event_id": "unique-id", "type": "followup.send", "lead_id": "uuid" }
{ "event_id": "unique-id", "type": "outbox.dispatch" }
```

A follow-up is sent at most once per lead, and only while the lead is new or contacted and has no appointment.

**Retries need a scheduler.** New events are sent right after each request, but retries run only when something triggers them: the `outbox-retry` workflow, or any cron calling `GET /api/cron/outbox` with `Authorization: Bearer <CRON_SECRET>`.

## Resend

Verify your sending domain, then set `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. Templates are in `src/lib/resend/templates.ts`. Each email has a dedupe key stored in `email_deliveries` and passed to Resend as its idempotency key. Set the business email in Settings to receive owner alerts.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev`, `build`, `start` | Run the app |
| `npm run check` | TypeScript, ESLint and tests |
| `npm test` | Tests only |
| `npm run db:start`, `db:stop`, `db:reset` | Local database |
| `npm run db:types` | Regenerate `src/types/database.ts` |

## Testing

Tests need `npm run db:start`. They use the real local Postgres, PostgREST and Auth, refuse non-local databases, never call Claude, Resend or n8n, and delete what they create. They cover leads, duplicates under concurrency, services, availability (including daylight saving), booking races, RLS for anonymous users, tenants and roles, authentication, invalid input, the Claude tool loop, outbox retries and webhooks.

## Deployment (Vercel or any Node host)

1. Push migrations and configure Supabase Auth as above.
2. Set the environment variables. `NEXT_PUBLIC_*` must be present at build time.
3. Deploy. `/api/chat` allows up to 150 seconds, so check your plan's function limit.
4. Set up the retry scheduler.
5. Send a test enquiry and check Settings > Recent notifications.

If chat replies fail, look for `api.unhandled` or `ai.call` in the logs. Logs are JSON and redact personal data by field name.
