import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { postToN8n } from "@/lib/n8n/client";
import { sendOnce, type Outgoing } from "@/lib/resend/send";
import { templates } from "@/lib/resend/templates";
import type { OutboundEvent } from "@/lib/validation";
import { bookAppointment } from "@/services/appointments";
import { backoffSeconds, dispatchOutbox, MAX_ATTEMPTS, sendFollowUp } from "@/services/events";
import { admin, at, makeBusiness, makeLead, makeService, makeUser, must } from "./helpers";

const okMail = () => {
  const sent: Outgoing[] = [];
  return { sent, fn: async (m: Outgoing) => { sent.push(m); return { id: randomUUID() }; } };
};
const deliveries = async (aggregate: string) =>
  Object.fromEntries((await must(admin().from("outbox_events").select("event_deliveries(*)").eq("aggregate_id", aggregate)))
    .flatMap((e) => e.event_deliveries).map((d) => [d.channel, d]));
const makeDue = async (aggregate: string, patch: object = {}) => {
  for (const d of Object.values(await deliveries(aggregate))) {
    if (d.status === "pending") await must(admin().from("event_deliveries").update({ next_attempt_at: new Date(0).toISOString(), ...patch }).eq("id", d.id).select());
  }
};
afterEach(() => vi.unstubAllEnvs());

describe("outbox", () => {
  it("delivers to both channels once", async () => {
    const b = await makeBusiness(), mail = okMail(), events: OutboundEvent[] = [];
    const lead = await makeLead(b.id);
    const run = () => dispatchOutbox({ businessId: b.id, email: mail.fn, n8n: async (e) => { events.push(e); } });
    expect(await run()).toMatchObject({ delivered: 2 });
    expect(await run()).toMatchObject({ delivered: 0 });
    expect(mail.sent.map((m) => m.template).sort()).toEqual(["customerEnquiry", "ownerNewLead"]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event_type: "lead.created", data: { lead_id: lead }, business: { id: b.id } });
  });

  it("n8n being down leaves the lead intact, sends emails, and retries with the same event id", async () => {
    const b = await makeBusiness(), mail = okMail(), ids: string[] = [];
    const lead = await makeLead(b.id);
    let down = true;
    const run = () => dispatchOutbox({ businessId: b.id, email: mail.fn, n8n: async (e) => { ids.push(e.event_id); if (down) throw new Error("n8n responded 503"); } });
    expect(await run()).toMatchObject({ delivered: 1, retrying: 1 });
    expect((await deliveries(lead)).n8n!).toMatchObject({ status: "pending", attempts: 1, last_error: "n8n responded 503" });
    expect(await run()).toMatchObject({ delivered: 0, retrying: 0 }); // backing off
    down = false;
    await makeDue(lead);
    expect(await run()).toMatchObject({ delivered: 1 });
    expect(new Set(ids).size).toBe(1);
    expect(mail.sent).toHaveLength(2); // no duplicate emails from the n8n retry
  });

  it("retries only the email that failed", async () => {
    const b = await makeBusiness(), sent: string[] = [];
    const lead = await makeLead(b.id);
    let broken = true;
    const run = () => dispatchOutbox({ businessId: b.id, n8n: null, email: async (m) => {
      if (broken && m.template === "customerEnquiry") throw new Error("Resend: rate_limit_exceeded");
      sent.push(m.template); return { id: "x" };
    } });
    await run();
    expect((await deliveries(lead)).email!.status).toBe("pending");
    broken = false;
    await makeDue(lead);
    await run();
    expect(sent.sort()).toEqual(["customerEnquiry", "ownerNewLead"]);
    expect((await deliveries(lead)).email!.status).toBe("delivered");
    expect(await must(admin().from("leads").select("id").eq("id", lead))).toHaveLength(1);
  });

  it("gives up after the maximum attempts and keeps the error", async () => {
    const b = await makeBusiness(), lead = await makeLead(b.id);
    const run = () => dispatchOutbox({ businessId: b.id, email: null, n8n: async () => { throw new Error("boom"); } });
    await run();
    await makeDue(lead, { attempts: MAX_ATTEMPTS - 1 });
    expect(await run()).toMatchObject({ failed: 1 });
    expect((await deliveries(lead)).n8n!).toMatchObject({ status: "failed", last_error: "boom" });
  });

  it("drains a backlog larger than one batch", async () => {
    const b = await makeBusiness();
    await Promise.all(Array.from({ length: 13 }, () => makeLead(b.id)));
    expect(await dispatchOutbox({ businessId: b.id, email: okMail().fn, n8n: async () => {} })).toMatchObject({ delivered: 26 });
  });

  it("skips unconfigured channels", async () => {
    const b = await makeBusiness(), lead = await makeLead(b.id);
    expect(await dispatchOutbox({ businessId: b.id })).toMatchObject({ skipped: 2 });
    expect((await deliveries(lead)).email!.status).toBe("skipped");
  });

  it("concurrent workers never deliver twice, and expired leases are recovered", async () => {
    const b = await makeBusiness(), seen: string[] = [];
    const lead = await makeLead(b.id);
    const run = () => dispatchOutbox({ businessId: b.id, email: null, n8n: async (e) => { await new Promise((r) => setTimeout(r, 100)); seen.push(e.event_id); } });
    await Promise.all([run(), run(), run(), run()]);
    expect(seen).toHaveLength(1);
    const d = (await deliveries(lead)).n8n!;
    await must(admin().from("event_deliveries").update({ status: "processing", locked_until: new Date(0).toISOString() }).eq("id", d.id).select());
    await run();
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
  });

  it("backs off exponentially up to a cap", () => {
    expect([1, 2, 3].map(backoffSeconds)).toEqual([30, 60, 120]);
    expect(backoffSeconds(50)).toBe(21_600);
  });

  it("sends the right emails through the appointment lifecycle", async () => {
    for (const [mode, expected] of [
      ["request", ["customerCancelled", "customerConfirmed", "customerRequested", "ownerAppointment"]],
      ["instant", ["customerCancelled", "customerConfirmed", "ownerAppointment"]],
    ] as const) {
      const b = await makeBusiness({ booking_mode: mode }), s = await makeService(b.id), mail = okMail();
      const { client } = await makeUser(b.id);
      const lead = await makeLead(b.id);
      await dispatchOutbox({ businessId: b.id, email: null, n8n: null }); // discard lead.created
      const a = await bookAppointment(admin(), b.id, { leadId: lead, serviceId: s.id, start: at(2, "10:00"), end: at(2, "11:00") });
      const run = () => dispatchOutbox({ businessId: b.id, email: mail.fn, n8n: null });
      await run();
      if (mode === "request") { await must(client.rpc("set_appointment_status", { p_appointment_id: a.id, p_status: "confirmed" })); await run(); }
      await must(client.rpc("set_appointment_status", { p_appointment_id: a.id, p_status: "cancelled" }));
      await run();
      expect(mail.sent.map((m) => m.template).sort()).toEqual(expected);
      expect(mail.sent.find((m) => m.template === "customerConfirmed")!.text).toContain("10:00 AM");
    }
  });
});

describe("email", () => {
  const message = (businessId: string, key: string): Outgoing => ({ businessId, eventId: null, template: "t", to: "c@example.test", subject: "s", html: "h", text: "t", dedupeKey: key });
  it("sends once per key, including concurrently, and recovers from failure", async () => {
    const b = await makeBusiness(), key = randomUUID(), mail = okMail();
    await expect(sendOnce(admin(), message(b.id, key), async () => { throw new Error("down"); })).rejects.toThrow("down");
    const rs = await Promise.allSettled([1, 2, 3].map(() => sendOnce(admin(), message(b.id, key), async (m) => { await new Promise((r) => setTimeout(r, 80)); return mail.fn(m); })));
    expect(rs.filter((r) => r.status === "fulfilled" && r.value === "sent")).toHaveLength(1);
    expect(await sendOnce(admin(), message(b.id, key), mail.fn)).toBe("duplicate");
    expect(mail.sent).toHaveLength(1);
  });
  it("escapes customer input and keeps subjects on one line", () => {
    const biz = { name: "A & B", phone: null, email: null, timezone: "UTC" };
    const m = templates.ownerNewLead(biz, { customer_name: "<b>x</b>\r\nBcc: a@b.c", email: "e@x.test", phone: "1", description: "<script>alert(1)</script>", address: null, service_name: null }, "https://x.test/l");
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
  it("does not echo the customer's free text back to an unverified address", () => {
    const biz = { name: "A", phone: null, email: null, timezone: "UTC" };
    const m = templates.customerEnquiry(biz, { customer_name: "Pat", service_name: null, ...{ description: "SPAM TEXT" } });
    expect(m.html + m.text).not.toContain("SPAM TEXT");
  });
});

describe("follow-up", () => {
  it("sends at most once, and not when booked, closed or unconfigured", async () => {
    const b = await makeBusiness(), s = await makeService(b.id), mail = okMail();
    const lead = await makeLead(b.id);
    expect(await sendFollowUp(admin(), lead, null)).toBe("skipped");
    expect(await sendFollowUp(admin(), lead, mail.fn)).toBe("sent");
    expect(await sendFollowUp(admin(), lead, mail.fn)).toBe("duplicate");
    expect(await sendFollowUp(admin(), await makeLead(b.id, { status: "lost" }), mail.fn)).toBe("skipped");
    const booked = await makeLead(b.id);
    await bookAppointment(admin(), b.id, { leadId: booked, serviceId: s.id, start: at(2, "10:00"), end: at(2, "11:00") });
    expect(await sendFollowUp(admin(), booked, mail.fn)).toBe("skipped");
    expect(mail.sent).toHaveLength(1);
  });
});

describe("n8n client", () => {
  const event: OutboundEvent = {
    event_id: randomUUID(), event_type: "lead.created", occurred_at: new Date().toISOString(),
    business: { id: randomUUID(), name: "B", timezone: "UTC", email: null },
    data: { lead_id: randomUUID(), customer_name: "P", email: "p@x.test", phone: "1", service_name: null, service_id: null, description: "d", address: null, source: "ai_chat" },
  };
  async function server(status: number, headers: Record<string, string> = {}) {
    const got: { headers: Record<string, unknown>; body: string }[] = [];
    const s = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c)).on("end", () => { got.push({ headers: req.headers, body }); res.writeHead(status, headers).end(); });
    });
    await new Promise<void>((r) => s.listen(0, r));
    vi.stubEnv("N8N_WEBHOOK_URL", `http://127.0.0.1:${(s.address() as { port: number }).port}/hook`);
    return { got, close: () => s.close() };
  }
  it("authenticates and identifies each event over real HTTP", async () => {
    const s = await server(200);
    await postToN8n(event);
    s.close();
    expect(s.got[0]!.headers).toMatchObject({ "x-webhook-secret": process.env.N8N_WEBHOOK_SECRET, "x-event-id": event.event_id, "x-event-type": "lead.created" });
    expect(JSON.parse(s.got[0]!.body)).toEqual(event);
  });
  it("fails on error statuses, redirects, unreachable hosts and invalid payloads", async () => {
    const bad = await server(500);
    await expect(postToN8n(event)).rejects.toThrow("500");
    bad.close();
    const moved = await server(302, { location: "http://127.0.0.1:1/" });
    await expect(postToN8n(event)).rejects.toThrow();
    moved.close();
    vi.stubEnv("N8N_WEBHOOK_URL", "http://127.0.0.1:1/");
    await expect(postToN8n(event)).rejects.toThrow();
    await expect(postToN8n({ ...event, data: {} } as never)).rejects.toThrow();
  });
});
