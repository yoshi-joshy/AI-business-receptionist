import { body, ok, requireSecret, route } from "@/lib/api";
import { env } from "@/lib/env";
import { AppError, fromDb } from "@/lib/errors";
import { log } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { adminClient } from "@/lib/supabase/admin";
import { inboundWebhook } from "@/lib/validation";
import { dispatchOutbox, sendFollowUp } from "@/services/events";

export const maxDuration = 60;

/** Calls from n8n: request a follow-up email, or retry the outbox. De-duplicated on event_id. */
export const POST = route(
  async (req) => {
    await rateLimit("n8n", clientIp(req), 120, 60);
    await requireSecret(req.headers.get("x-webhook-secret"), env().N8N_WEBHOOK_SECRET);
    const event = await body(req, inboundWebhook);
    const db = adminClient();
    const { data: claim, error } = await db.rpc("claim_webhook", { p_event_id: event.event_id, p_event_type: event.type });
    if (error) throw fromDb(error);
    if (claim === "duplicate") return ok({ duplicate: true });
    if (claim === "in_progress") throw new AppError("in_progress", 409, "This event is already being processed.");
    const record = (status: string, last_error: string | null) =>
      db.from("webhook_receipts").update({ status, last_error, locked_until: null }).eq("event_id", event.event_id);
    try {
      const result = event.type === "followup.send" ? await sendFollowUp(db, event.lead_id) : await dispatchOutbox();
      await record("completed", null);
      return ok({ duplicate: false, result });
    } catch (e) {
      log.error("webhook.failed", { eventId: event.event_id, type: event.type, error: e });
      await record("failed", (e instanceof Error ? e.message : "failed").slice(0, 300));
      throw e; // 5xx tells n8n to retry; the failed receipt allows reprocessing
    }
  },
  { skipOriginCheck: true },
);
