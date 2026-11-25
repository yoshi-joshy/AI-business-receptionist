import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
  }),
  headers: async () => new Headers(),
}));
const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/anthropic/client", async (o) => ({ ...(await o<typeof import("@/lib/anthropic/client")>()), createMessage: create }));

import * as chat from "@/app/api/chat/route";
import * as services from "@/app/api/services/route";
import * as serviceById from "@/app/api/services/[id]/route";
import * as leads from "@/app/api/leads/route";
import * as leadById from "@/app/api/leads/[id]/route";
import * as notes from "@/app/api/leads/[id]/notes/route";
import * as appts from "@/app/api/appointments/route";
import * as availability from "@/app/api/appointments/availability/route";
import * as apptById from "@/app/api/appointments/[id]/route";
import * as settings from "@/app/api/settings/route";
import * as team from "@/app/api/team/route";
import * as onboarding from "@/app/api/onboarding/route";
import * as n8n from "@/app/api/webhooks/n8n/route";
import * as cron from "@/app/api/cron/outbox/route";
import { userClient } from "@/lib/supabase/server";
import type { Business, Service } from "@/types";
import { admin, dayIn, everyDay, makeBusiness, makeLead, makeService, makeUser, must, PASSWORD } from "./helpers";

const ORIGIN = "http://localhost:3000";
interface Opts { method?: string; json?: unknown; raw?: string; headers?: Record<string, string> }
const req = (path: string, o: Opts = {}) =>
  new NextRequest(ORIGIN + path, {
    method: o.method ?? "GET",
    headers: { origin: ORIGIN, "x-forwarded-for": randomUUID(), ...(o.json !== undefined || o.raw !== undefined ? { "content-type": "application/json" } : {}), ...o.headers },
    body: o.raw ?? (o.json !== undefined ? JSON.stringify(o.json) : undefined),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const none = undefined as never;
const read = async (r: Response) => ({ status: r.status, body: await r.json() });
async function login(u: { email: string }) {
  jar.clear();
  const { error } = await (await userClient()).auth.signInWithPassword({ email: u.email, password: PASSWORD });
  if (error) throw error;
}

let b: Business, s: Service, owner: { email: string; id: string }, staff: { email: string };
let other: Business;
beforeAll(async () => {
  b = await makeBusiness();
  s = await makeService(b.id);
  owner = await makeUser(b.id);
  staff = await makeUser(b.id, "staff");
  other = await makeBusiness();
});
beforeEach(() => {
  jar.clear();
  create.mockReset();
  create.mockResolvedValue({ model: "t", stop_reason: "end_turn", content: [{ type: "text", text: "Hello" }], usage: { input_tokens: 1, output_tokens: 1 } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("authentication", () => {
  it("rejects every dashboard route when signed out", async () => {
    const id = randomUUID();
    const rs = [
      services.GET(req("/x"), none), services.POST(req("/x", { method: "POST", json: {} }), none),
      serviceById.PATCH(req("/x", { method: "PATCH", json: {} }), ctx(id)), serviceById.DELETE(req("/x", { method: "DELETE" }), ctx(id)),
      leads.GET(req("/x"), none), leadById.GET(req("/x"), ctx(id)), leadById.PATCH(req("/x", { method: "PATCH", json: {} }), ctx(id)),
      notes.POST(req("/x", { method: "POST", json: {} }), ctx(id)), appts.GET(req("/x"), none), appts.POST(req("/x", { method: "POST", json: {} }), none),
      availability.GET(req("/x"), none), apptById.GET(req("/x"), ctx(id)), apptById.PATCH(req("/x", { method: "PATCH", json: {} }), ctx(id)),
      settings.GET(req("/x"), none), settings.PATCH(req("/x", { method: "PATCH", json: {} }), none), team.GET(req("/x"), none),
      team.POST(req("/x", { method: "POST", json: {} }), none), onboarding.POST(req("/x", { method: "POST", json: {} }), none),
    ];
    for (const r of await Promise.all(rs)) expect(r.status).toBe(401);
  });
  it("accepts a valid session, rejects wrong passwords and forged cookies", async () => {
    const bad = await (await userClient()).auth.signInWithPassword({ email: owner.email, password: "wrong-password-1" });
    expect(bad.error).not.toBeNull();
    await login(owner);
    expect((await leads.GET(req("/x"), none)).status).toBe(200);
    for (const k of jar.keys()) jar.set(k, "base64-" + Buffer.from(JSON.stringify({ access_token: "a.b.c", refresh_token: "x", expires_at: 9999999999, user: { id: owner.id } })).toString("base64url"));
    expect((await leads.GET(req("/x"), none)).status).toBe(401);
  });
  it("blocks cross-site writes", async () => {
    await login(owner);
    const r = await settings.PATCH(req("/x", { method: "PATCH", json: {}, headers: { origin: "https://evil.test" } }), none);
    expect(await read(r)).toMatchObject({ status: 403, body: { ok: false, error: { code: "bad_origin" } } });
  });
  it("onboards a new user once", async () => {
    const u = await makeUser(null);
    await login(u);
    expect((await leads.GET(req("/x"), none)).status).toBe(401);
    const json = { business_name: "Über Plumbing & Co!", full_name: "Max", timezone: "Europe/Berlin" };
    expect((await read(await onboarding.POST(req("/x", { method: "POST", json }), none))).status).toBe(201);
    expect((await leads.GET(req("/x"), none)).status).toBe(200);
    expect((await onboarding.POST(req("/x", { method: "POST", json }), none)).status).toBe(409);
  });
});

describe("authorisation", () => {
  it("staff cannot change services, settings or the team", async () => {
    await login(staff);
    expect((await services.POST(req("/x", { method: "POST", json: {} }), none)).status).toBe(403);
    expect((await serviceById.DELETE(req("/x", { method: "DELETE" }), ctx(s.id))).status).toBe(403);
    expect((await settings.PATCH(req("/x", { method: "PATCH", json: {} }), none)).status).toBe(403);
    expect((await team.POST(req("/x", { method: "POST", json: {} }), none)).status).toBe(403);
  });
  it("hides other businesses' records", async () => {
    await login(owner);
    const lead = await makeLead(other.id), svc = await makeService(other.id);
    expect((await leadById.GET(req("/x"), ctx(lead))).status).toBe(404);
    expect((await leadById.PATCH(req("/x", { method: "PATCH", json: { status: "lost" } }), ctx(lead))).status).toBe(404);
    expect((await notes.POST(req("/x", { method: "POST", json: { content: "x" } }), ctx(lead))).status).toBe(404);
    expect((await serviceById.PATCH(req("/x", { method: "PATCH", json: { active: false } }), ctx(svc.id))).status).toBe(404);
    expect((await availability.GET(req(`/x?date=${dayIn(2)}&service_id=${svc.id}`), none)).status).toBe(422);
  });
});

describe("dashboard operations", () => {
  beforeEach(() => login(owner));
  it("manages leads and notes", async () => {
    const id = await makeLead(b.id, { customer_name: "Findable Person" });
    expect((await read(await leads.GET(req("/x?q=findable"), none))).body.data.leads).toMatchObject([{ id }]);
    expect((await read(await leadById.PATCH(req("/x", { method: "PATCH", json: { status: "qualified" } }), ctx(id)))).body.data.lead.status).toBe("qualified");
    expect((await notes.POST(req("/x", { method: "POST", json: { content: "Called" } }), ctx(id))).status).toBe(201);
    expect((await read(await leadById.GET(req("/x"), ctx(id)))).body.data.notes).toMatchObject([{ content: "Called", profiles: { full_name: "owner" } }]);
  });
  it("books from availability, then confirms, annotates and completes", async () => {
    const lead = await makeLead(b.id);
    const slot = (await read(await availability.GET(req(`/x?date=${dayIn(3)}&service_id=${s.id}`), none))).body.data.slots[0];
    const post = () => appts.POST(req("/x", { method: "POST", json: { lead_id: lead, service_id: s.id, start: slot.start, end: slot.end } }), none);
    const made = await read(await post());
    expect(made.status).toBe(201);
    expect((await post()).status).toBe(200);
    const id = made.body.data.appointment.id;
    expect((await read(await apptById.PATCH(req("/x", { method: "PATCH", json: { status: "confirmed", notes: "Gate code" } }), ctx(id)))).body.data.appointment).toMatchObject({ status: "confirmed", notes: "Gate code" });
    expect((await apptById.PATCH(req("/x", { method: "PATCH", json: { status: "completed" } }), ctx(id))).status).toBe(200);
    expect((await apptById.PATCH(req("/x", { method: "PATCH", json: { status: "cancelled" } }), ctx(id))).status).toBe(409);
  });
  it("updates settings", async () => {
    const json = { name: "New name", description: "", email: "a@b.test", phone: null, timezone: "Europe/London", address: null, business_hours: everyDay(), booking_mode: "instant", slot_interval_minutes: 30, buffer_minutes: 0, min_notice_minutes: 0, max_advance_days: 60, closed_dates: [] };
    expect((await read(await settings.PATCH(req("/x", { method: "PATCH", json }), none))).body.data.business).toMatchObject({ name: "New name", timezone: "Europe/London" });
    await admin().from("businesses").update({ timezone: "Australia/Sydney", booking_mode: "request" }).eq("id", b.id);
  });
  it("invites staff", async () => {
    const email = `invite-${randomUUID()}@example.test`;
    const r = await read(await team.POST(req("/x", { method: "POST", json: { email, full_name: "Sam" } }), none));
    expect(r.status).toBe(201);
    expect(await must(admin().from("profiles").select("role, business_id").eq("email", email))).toEqual([{ role: "staff", business_id: b.id }]);
    expect((await team.POST(req("/x", { method: "POST", json: { email: staff.email, full_name: "Sam" } }), none)).status).toBe(409);
  });
});

describe("invalid input", () => {
  beforeEach(() => login(owner));
  const cases: [string, () => Promise<Response>, number][] = [
    ["malformed JSON", () => services.POST(req("/x", { method: "POST", raw: "{" }), none), 400],
    ["wrong content type", () => services.POST(req("/x", { method: "POST", raw: "a=1", headers: { "content-type": "text/plain" } }), none), 415],
    ["oversized body", () => services.POST(req("/x", { method: "POST", raw: JSON.stringify({ a: "x".repeat(70_000) }) }), none), 413],
    ["inverted prices", () => services.POST(req("/x", { method: "POST", json: { name: "x", description: "", price_from: 9, price_to: 1, estimated_duration: 60, active: true } }), none), 422],
    ["unknown fields", () => leadById.PATCH(req("/x", { method: "PATCH", json: { status: "new", email: "x@x.test" } }), ctx(randomUUID())), 422],
    ["bad status", () => leadById.PATCH(req("/x", { method: "PATCH", json: { status: "won" } }), ctx(randomUUID())), 422],
    ["bad id", () => leadById.GET(req("/x"), ctx("1 or 1=1")), 422],
    ["bad date", () => availability.GET(req(`/x?date=2027-13-40&service_id=${randomUUID()}`), none), 422],
    ["empty patch", () => apptById.PATCH(req("/x", { method: "PATCH", json: {} }), ctx(randomUUID())), 422],
    ["non-ISO start", () => appts.POST(req("/x", { method: "POST", json: { lead_id: randomUUID(), service_id: randomUUID(), start: "tomorrow", end: "later" } }), none), 422],
  ];
  it.each(cases)("%s", async (_n, run, status) => {
    const r = await read(await run());
    expect(r.status).toBe(status);
    expect(r.body).toMatchObject({ ok: false, error: { code: expect.any(String), message: expect.any(String) } });
  });
});

describe("public chat", () => {
  const post = (json: object, headers: Record<string, string> = {}) => chat.POST(req("/api/chat", { method: "POST", json, headers }), none);
  const msg = (o: object = {}) => ({ business: b.slug, message: "Hi", clientMessageId: randomUUID(), ...o });
  it("replies without an account, sets an httpOnly session and restores it", async () => {
    const r = await post(msg());
    expect((await r.clone().json()).data.messages).toMatchObject([{ role: "assistant", content: "Hello" }]);
    const cookie = r.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    const value = cookie.split(";")[0]!;
    const get = (c?: string) => chat.GET(req(`/api/chat?business=${b.slug}`, { headers: c ? { cookie: c } : {} }), none).then(read);
    expect((await get(value)).body.data.messages).toHaveLength(2);
    expect((await get()).body.data.messages).toEqual([]);
    expect((await get("chat_session=guess")).body.data.messages).toEqual([]);
    const del = await chat.DELETE(req(`/api/chat?business=${b.slug}`, { method: "DELETE", headers: { cookie: value } }), none);
    expect(del.status).toBe(200);
    expect((await get(value)).body.data.messages).toEqual([]);
  });
  it("validates input and unknown businesses", async () => {
    expect((await post(msg({ message: "  " }))).status).toBe(422);
    expect((await post(msg({ message: "x".repeat(2001) }))).status).toBe(422);
    expect((await post(msg({ clientMessageId: "1" }))).status).toBe(422);
    expect((await post(msg({ business: "no-such-business" }))).status).toBe(404);
    expect((await post(msg(), { origin: "https://evil.test" })).status).toBe(403);
  });
  it("returns a safe error when the AI fails", async () => {
    create.mockRejectedValue(new Error("x-api-key sk-ant-leak invalid"));
    const r = await read(await post(msg()));
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain("sk-ant");
  });
  it("keeps the session when the AI fails, so a retry continues the same conversation", async () => {
    create.mockRejectedValueOnce(new Error("overloaded"));
    const m = msg();
    const failed = await post(m);
    expect(failed.status).toBe(500);
    const cookie = failed.headers.get("set-cookie")!.split(";")[0]!;
    expect((await post(m, { cookie })).status).toBe(200);
    const r = await read(await chat.GET(req(`/api/chat?business=${b.slug}`, { headers: { cookie } }), none));
    expect(r.body.data.messages.map((x: { role: string }) => x.role)).toEqual(["user", "assistant"]);
  });
  it("rate limits by trusted client address, ignoring spoofed hops", async () => {
    const ip = randomUUID();
    const statuses: number[] = [];
    for (let i = 0; i < 13; i++) statuses.push((await post(msg({ message: "" }), { "x-forwarded-for": `${randomUUID()}, ${ip}` })).status);
    expect(statuses.slice(0, 12).every((x) => x === 422)).toBe(true);
    expect(statuses[12]).toBe(429);
  });
});

describe("webhooks", () => {
  const hook = (json: unknown, secret = process.env.N8N_WEBHOOK_SECRET!) => n8n.POST(req("/x", { method: "POST", json, headers: { "x-webhook-secret": secret } }), none).then(read);
  it("requires the secret", async () => {
    expect((await hook({}, "wrong")).status).toBe(401);
    expect((await hook({}, "")).status).toBe(401);
    expect((await cron.GET(req("/x"), none)).status).toBe(401);
    expect((await cron.GET(req("/x", { headers: { authorization: "Bearer nope" } }), none)).status).toBe(401);
  });
  it("validates payloads", async () => {
    expect((await hook({ event_id: randomUUID(), type: "leads.delete" })).status).toBe(422);
    expect((await hook({ event_id: "x", type: "outbox.dispatch" })).status).toBe(422);
  });
  it("processes an event once", async () => {
    const e = { event_id: randomUUID(), type: "followup.send", lead_id: await makeLead(b.id) };
    expect(await hook(e)).toMatchObject({ status: 200, body: { data: { duplicate: false, result: "skipped" } } });
    expect(await hook(e)).toMatchObject({ status: 200, body: { data: { duplicate: true } } });
  });
  it("reports concurrent processing and allows retry after failure", async () => {
    const id = randomUUID();
    await must(admin().from("webhook_receipts").insert({ event_id: id, event_type: "followup.send", locked_until: new Date(Date.now() + 60_000).toISOString() }).select());
    const e = { event_id: id, type: "followup.send", lead_id: randomUUID() };
    expect((await hook(e)).status).toBe(409);
    await must(admin().from("webhook_receipts").update({ status: "failed" }).eq("event_id", id).select());
    expect(await hook(e)).toMatchObject({ status: 200, body: { data: { duplicate: false } } });
  });
});
