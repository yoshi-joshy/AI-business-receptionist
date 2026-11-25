import "server-only";
import { env } from "@/lib/env";
import { fromDb } from "@/lib/errors";
import { log } from "@/lib/logger";
import { n8nConfigured, postToN8n } from "@/lib/n8n/client";
import { emailConfigured, resendTransport, sendOnce, type Outgoing, type Transport } from "@/lib/resend/send";
import { templates } from "@/lib/resend/templates";
import { adminClient } from "@/lib/supabase/admin";
import { outboundEvent, type OutboundEvent } from "@/lib/validation";
import type { Business, Db } from "@/types";

export const MAX_ATTEMPTS = 8;
const BATCH = 20;

/** 30s, 1m, 2m, 4m ... capped at 6h. */
export const backoffSeconds = (attempt: number) => Math.min(30 * 2 ** (attempt - 1), 21_600);

export interface DispatchDeps {
  db?: Db;
  email?: Transport | null; // null = not configured
  n8n?: ((e: OutboundEvent) => Promise<void>) | null;
  businessId?: string;
}

/** Sends due deliveries. Safe to run concurrently; each channel retries independently. */
export async function dispatchOutbox(deps: DispatchDeps = {}) {
  const db = deps.db ?? adminClient();
  const email = deps.email !== undefined ? deps.email : emailConfigured() ? resendTransport : null;
  const n8n = deps.n8n !== undefined ? deps.n8n : n8nConfigured() ? postToN8n : null;

  const summary = { delivered: 0, skipped: 0, retrying: 0, failed: 0 };
  const stopAt = Date.now() + 30_000;
  // Drain the backlog in batches so old events cannot starve new ones. Failures back off, so this terminates.
  for (;;) {
    const { data: claimed, error } = await db.rpc("claim_event_deliveries", { p_limit: BATCH, p_business_id: deps.businessId });
    if (error) throw fromDb(error);

    await Promise.all(
      claimed.map(async (d) => {
        try {
          const target = d.channel === "email" ? email : n8n;
          if (!target) {
            await finish(db, d.delivery_id, d.attempts, { status: "skipped", last_error: "not configured" });
            summary.skipped++;
            return;
          }
          const { data: business, error: e } = await db.from("businesses").select("*").eq("id", d.business_id).single();
          if (e) throw fromDb(e);
          const event = outboundEvent.parse({
            event_id: d.event_id, event_type: d.event_type, occurred_at: d.event_created_at,
            business: { id: business.id, name: business.name, timezone: business.timezone, email: business.email },
            data: d.payload,
          });
          if (d.channel === "email") await emailEvent(db, business, event, email!);
          else await n8n!(event);
          await finish(db, d.delivery_id, d.attempts, { status: "delivered", delivered_at: new Date().toISOString(), last_error: null });
          summary.delivered++;
        } catch (e) {
          const message = (e instanceof Error ? e.message : "failed").slice(0, 300);
          const dead = d.attempts >= MAX_ATTEMPTS;
          log.warn("outbox.delivery_failed", { eventId: d.event_id, channel: d.channel, attempts: d.attempts, dead, reason: message });
          await finish(db, d.delivery_id, d.attempts, dead
            ? { status: "failed", last_error: message }
            : { status: "pending", last_error: message, next_attempt_at: new Date(Date.now() + backoffSeconds(d.attempts) * 1000).toISOString() },
          ).catch((err) => log.error("outbox.record_failed", { eventId: d.event_id, error: err })); // lease expiry recovers it
          if (dead) summary.failed++;
          else summary.retrying++;
        }
      }),
    );
    if (claimed.length < BATCH || Date.now() > stopAt) break;
  }
  return summary;
}

/** The attempts match stops a worker whose lease expired from overwriting a newer attempt. */
async function finish(db: Db, id: string, attempts: number, patch: { status: string; last_error: string | null; delivered_at?: string; next_attempt_at?: string }) {
  const { error } = await db.from("event_deliveries").update({ ...patch, locked_until: null }).eq("id", id).eq("attempts", attempts);
  if (error) throw fromDb(error);
}

async function emailEvent(db: Db, business: Business, event: OutboundEvent, transport: Transport) {
  const app = env().NEXT_PUBLIC_APP_URL;
  const out: Outgoing[] = [];
  const add = (template: keyof typeof templates, to: string | null, mail: { subject: string; html: string; text: string }, replyTo?: string | null) => {
    if (to) out.push({ ...mail, businessId: business.id, eventId: event.event_id, template, to, replyTo, dedupeKey: `${event.event_id}:${template}` });
  };
  const d = event.data;
  switch (event.event_type) {
    case "lead.created":
      add("ownerNewLead", business.email, templates.ownerNewLead(business, event.data, `${app}/dashboard/leads/${d.lead_id}`), d.email);
      add("customerEnquiry", d.email, templates.customerEnquiry(business, event.data), business.email);
      break;
    case "appointment.requested":
      add("ownerAppointment", business.email, templates.ownerAppointment(business, event.data, "requested", `${app}/dashboard/appointments`), d.email);
      add("customerRequested", d.email, templates.customerRequested(business, event.data), business.email);
      break;
    case "appointment.confirmed": {
      add("customerConfirmed", d.email, templates.customerConfirmed(business, event.data), business.email);
      // Instant bookings were never "requested", so the owner has not heard about them yet.
      const { count, error } = await db.from("outbox_events").select("id", { count: "exact", head: true })
        .eq("event_type", "appointment.requested").eq("aggregate_id", event.data.appointment_id);
      if (error) throw fromDb(error);
      if (!count) add("ownerAppointment", business.email, templates.ownerAppointment(business, event.data, "confirmed", `${app}/dashboard/appointments`), d.email);
      break;
    }
    case "appointment.cancelled":
      add("customerCancelled", d.email, templates.customerCancelled(business, event.data), business.email);
      break;
  }
  // Attempt every message even if one fails; a retry skips the ones already sent.
  const results = await Promise.allSettled(out.map((m) => sendOnce(db, m, transport)));
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}

/** Follow-up requested by n8n. At most one per lead, and only while the lead is still open and unbooked. */
export async function sendFollowUp(db: Db, leadId: string, transport?: Transport | null): Promise<"sent" | "duplicate" | "skipped"> {
  const send = transport !== undefined ? transport : emailConfigured() ? resendTransport : null;
  if (!send) return "skipped";
  const { data: lead, error } = await db.from("leads").select("*, services(name), businesses(*)").eq("id", leadId).maybeSingle();
  if (error) throw fromDb(error);
  if (!lead?.businesses || !["new", "contacted"].includes(lead.status)) return "skipped";
  const { count, error: e2 } = await db.from("appointments").select("id", { count: "exact", head: true }).eq("lead_id", leadId);
  if (e2) throw fromDb(e2);
  if (count) return "skipped";
  const b = lead.businesses;
  const mail = templates.customerFollowUp(b, { customer_name: lead.customer_name, service_name: lead.services?.name ?? null });
  return sendOnce(db, { ...mail, businessId: b.id, eventId: null, template: "customerFollowUp", to: lead.email, replyTo: b.email, dedupeKey: `followup:${leadId}` }, send);
}

/** Fire-and-forget wrapper for use inside next/server after(). */
export async function dispatchQuietly() {
  try {
    await dispatchOutbox();
  } catch (error) {
    log.error("outbox.dispatch_failed", { error });
  }
}
