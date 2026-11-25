import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";
import { fromDb } from "@/lib/errors";
import type { Db } from "@/types";
import type { Email } from "./templates";

export interface Outgoing extends Email {
  businessId: string;
  eventId: string | null;
  template: string;
  to: string;
  replyTo?: string | null;
  dedupeKey: string;
}
export type Transport = (m: Outgoing) => Promise<{ id: string }>;

export const emailConfigured = () => Boolean(env().RESEND_API_KEY && env().RESEND_FROM_EMAIL);

export const resendTransport: Transport = async (m) => {
  const e = env();
  const { data, error } = await new Resend(e.RESEND_API_KEY).emails.send(
    { from: e.RESEND_FROM_EMAIL!, to: m.to, subject: m.subject, html: m.html, text: m.text, ...(m.replyTo ? { replyTo: m.replyTo } : {}) },
    { idempotencyKey: m.dedupeKey },
  );
  if (error) throw new Error(`Resend: ${error.name}`);
  return { id: data.id };
};

/**
 * Sends at most once per dedupeKey. The claim row covers retries; Resend's idempotency key
 * covers a crash between sending and recording.
 */
export async function sendOnce(db: Db, m: Outgoing, transport: Transport = resendTransport): Promise<"sent" | "duplicate"> {
  const { data: claimed, error } = await db.rpc("claim_email", {
    p_business_id: m.businessId,
    p_event_id: m.eventId as string, // nullable in SQL; generated types cannot express it
    p_template: m.template,
    p_recipient: m.to,
    p_dedupe_key: m.dedupeKey,
  });
  if (error) throw fromDb(error);
  if (!claimed) return "duplicate";
  let id: string;
  try {
    ({ id } = await transport(m));
  } catch (e) {
    await db.from("email_deliveries").update({ status: "failed", locked_until: null, last_error: (e instanceof Error ? e.message : "send failed").slice(0, 300) }).eq("dedupe_key", m.dedupeKey);
    throw e;
  }
  const { error: e2 } = await db.from("email_deliveries")
    .update({ status: "sent", provider_id: id, sent_at: new Date().toISOString(), locked_until: null, last_error: null }).eq("dedupe_key", m.dedupeKey);
  if (e2) throw fromDb(e2);
  return "sent";
}
