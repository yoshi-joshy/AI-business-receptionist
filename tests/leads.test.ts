import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createLead, getLead, listLeads } from "@/services/leads";
import { createService, deleteService, listActiveServices, updateService } from "@/services/business";
import type { Business, Service } from "@/types";
import { admin, at, makeBusiness, makeConversation, makeService, makeUser, must } from "./helpers";

let b: Business, s: Service;
beforeAll(async () => {
  b = await makeBusiness();
  s = await makeService(b.id);
});
const input = (o: object = {}) => ({ customer_name: "Ana Silva", email: `ana-${randomUUID().slice(0, 8)}@example.test`, phone: "+61 400 000 111", description: "Blocked sink", service_id: s.id, ...o });
const opts = (k: string = randomUUID(), conversationId?: string) => ({ idempotencyKey: k, source: "ai_chat", conversationId });
const count = async (email: string) => (await must(admin().from("leads").select("id").eq("email", email))).length;

describe("lead creation", () => {
  it("saves the lead, links the conversation and queues both notifications", async () => {
    const c = await makeConversation(b.id);
    const v = input({ qualification: { urgency: "high" }, address: "1 High St" });
    const r = await createLead(admin(), b.id, v, opts(undefined, c));
    expect(r.duplicate).toBe(false);
    const { lead, conversationIds } = await getLead(admin(), b.id, r.leadId);
    expect(lead).toMatchObject({ customer_name: "Ana Silva", status: "new", source: "ai_chat", address: "1 High St", qualification_data: { urgency: "high" } });
    expect(conversationIds).toEqual([c]);
    const events = await must(admin().from("outbox_events").select("event_type, event_deliveries(channel)").eq("aggregate_id", r.leadId));
    expect(events).toHaveLength(1);
    expect(events[0]!.event_deliveries.map((d) => d.channel).sort()).toEqual(["email", "n8n"]);
  });

  it("returns the same lead for a repeated idempotency key", async () => {
    const v = input(), k = randomUUID();
    const a = await createLead(admin(), b.id, v, opts(k));
    const again = await createLead(admin(), b.id, v, opts(k));
    expect(again).toEqual({ leadId: a.leadId, duplicate: true });
    expect(await count(v.email)).toBe(1);
  });

  it("creates one lead under 10 concurrent submissions, same or different keys", async () => {
    for (const key of [(): string => "same-key-" + b.id, (): string => randomUUID()]) {
      const v = input();
      const k0 = key();
      const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => createLead(admin(), b.id, v, opts(i === 0 ? k0 : key()))));
      expect(new Set(rs.map((r) => r.leadId)).size).toBe(1);
      expect(rs.filter((r) => !r.duplicate)).toHaveLength(1);
      expect(await count(v.email)).toBe(1);
    }
  });

  it("keeps differing details from a duplicate as a note", async () => {
    const v = input();
    const a = await createLead(admin(), b.id, v, opts());
    await createLead(admin(), b.id, { ...v, description: "Also the shower" }, opts());
    await createLead(admin(), b.id, { ...v, description: "Also the shower" }, opts());
    const { notes } = await getLead(admin(), b.id, a.leadId);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.content).toContain("Also the shower");
  });

  it("does not merge when the phone differs, the service differs, or the lead is closed", async () => {
    const v = input();
    const a = await createLead(admin(), b.id, v, opts());
    expect((await createLead(admin(), b.id, { ...v, phone: "+61 499 999 999" }, opts())).duplicate).toBe(false);
    expect((await createLead(admin(), b.id, { ...v, service_id: null }, opts())).duplicate).toBe(false);
    await admin().from("leads").update({ status: "lost" }).eq("email", v.email);
    expect((await createLead(admin(), b.id, v, opts())).leadId).not.toBe(a.leadId);
  });

  it("rejects invalid details, unknown services and other businesses' services", async () => {
    await expect(createLead(admin(), b.id, input({ email: "nope" }), opts())).rejects.toThrow();
    await expect(createLead(admin(), b.id, input({ phone: "call me" }), opts())).rejects.toThrow();
    await expect(createLead(admin(), b.id, input({ customer_name: "win at https://spam.test" }), opts())).rejects.toThrow();
    const other = await makeService((await makeBusiness()).id);
    await expect(createLead(admin(), b.id, input({ service_id: other.id }), opts())).rejects.toMatchObject({ code: "service_not_found" });
    const inactive = await makeService(b.id, { active: false });
    await expect(createLead(admin(), b.id, input({ service_id: inactive.id }), opts())).rejects.toMatchObject({ code: "service_not_found" });
  });
});

describe("lead search", () => {
  it("searches, filters, sorts and survives filter-syntax characters", async () => {
    const biz = await makeBusiness();
    const svc = await makeService(biz.id);
    const mk = (n: string, sid: string | null) => createLead(admin(), biz.id, input({ customer_name: n, service_id: sid }), opts());
    const first = await mk("Zoe First", svc.id);
    const second = await mk("Yan Second", null);
    await admin().from("leads").update({ status: "qualified" }).eq("id", first.leadId);
    const q = { sort: "newest" as const, page: 1 };
    const ids = async (o: object) => (await listLeads(admin(), biz.id, { ...q, ...o })).leads.map((l) => l.id);
    expect(await ids({})).toEqual([second.leadId, first.leadId]);
    expect(await ids({ sort: "oldest" })).toEqual([first.leadId, second.leadId]);
    expect(await ids({ q: "zoe" })).toEqual([first.leadId]);
    expect(await ids({ status: "qualified" })).toEqual([first.leadId]);
    expect(await ids({ service: svc.id })).toEqual([first.leadId]);
    expect(await ids({ q: 'x",status.eq.new),(id.neq.0' })).toEqual([]);
    expect(await ids({ q: "%" })).toHaveLength(2);
    expect(await ids({ page: 99 })).toEqual([]);
  });
});

describe("services", () => {
  it("returns only active services of the business", async () => {
    const biz = await makeBusiness();
    const on = await makeService(biz.id, { name: "On" });
    await makeService(biz.id, { name: "Off", active: false });
    expect((await listActiveServices(admin(), biz.id)).map((x) => x.id)).toEqual([on.id]);
  });
  it("creates, edits, rejects duplicates and bad prices, and refuses to delete one in use", async () => {
    const biz = await makeBusiness();
    const { client } = await makeUser(biz.id);
    const base = { name: "Gutters", description: "", price_from: 10, price_to: 20, estimated_duration: 60, active: true };
    const svc = await createService(client, biz.id, base);
    await expect(createService(client, biz.id, { ...base, name: " gutters " })).rejects.toMatchObject({ status: 409 });
    expect((await updateService(client, biz.id, svc.id, { price_to: null })).price_to).toBeNull();
    await expect(updateService(client, biz.id, svc.id, { price_to: 1 })).rejects.toMatchObject({ code: "invalid_input" });
    const { leadId } = await createLead(admin(), biz.id, input({ service_id: svc.id }), opts());
    await must(admin().from("appointments").insert({ business_id: biz.id, lead_id: leadId, service_id: svc.id, scheduled_start: at(2, "10:00"), scheduled_end: at(2, "11:00") }).select());
    await expect(deleteService(client, biz.id, svc.id)).rejects.toMatchObject({ code: "in_use" });
    const spare = await makeService(biz.id);
    const l2 = await createLead(admin(), biz.id, input({ service_id: spare.id }), opts());
    await deleteService(client, biz.id, spare.id);
    expect((await getLead(admin(), biz.id, l2.leadId)).lead.service_id).toBeNull();
  });
});
