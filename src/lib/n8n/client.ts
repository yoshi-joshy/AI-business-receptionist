import "server-only";
import { env } from "@/lib/env";
import { outboundEvent, type OutboundEvent } from "@/lib/validation";

export const n8nConfigured = () => Boolean(env().N8N_WEBHOOK_URL && env().N8N_WEBHOOK_SECRET);

/** Posts one validated event. n8n should treat X-Event-Id as the de-duplication key. */
export async function postToN8n(event: OutboundEvent): Promise<void> {
  const payload = outboundEvent.parse(event);
  const { N8N_WEBHOOK_URL, N8N_WEBHOOK_SECRET } = env();
  const res = await fetch(N8N_WEBHOOK_URL!, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Webhook-Secret": N8N_WEBHOOK_SECRET!,
      "X-Event-Id": payload.event_id,
      "X-Event-Type": payload.event_type,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
    redirect: "error", // never forward the secret to another host
  });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`n8n responded ${res.status}`);
}
