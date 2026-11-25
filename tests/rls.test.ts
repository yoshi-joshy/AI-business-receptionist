import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/types/database";
import { admin, anon, at, makeBusiness, makeConversation, makeLead, makeService, makeUser, must } from "./helpers";

type Table = keyof Database["public"]["Tables"];
const TABLES: Table[] = ["businesses", "profiles", "services", "leads", "lead_notes", "conversations", "conversation_leads", "messages",
  "appointments", "outbox_events", "event_deliveries", "email_deliveries", "webhook_receipts", "rate_limits"];
type User = Awaited<ReturnType<typeof makeUser>>;

async function tenant() {
  const b = await makeBusiness();
  const s = await makeService(b.id);
  const lead = await makeLead(b.id, { service_id: s.id });
  const conversation = await makeConversation(b.id);
  await must(admin().from("conversation_leads").insert({ conversation_id: conversation, lead_id: lead, business_id: b.id }).select());
  await must(admin().from("messages").insert({ conversation_id: conversation, role: "user", content: "private" }).select());
  await must(admin().from("lead_notes").insert({ business_id: b.id, lead_id: lead, content: "note" }).select());
  const appt = await must(admin().from("appointments").insert({ business_id: b.id, lead_id: lead, service_id: s.id, scheduled_start: at(2, "10:00"), scheduled_end: at(2, "11:00") }).select().single());
  return { b, s, lead, conversation, appt: appt.id, owner: await makeUser(b.id, "owner"), staff: await makeUser(b.id, "staff") };
}
let A: Awaited<ReturnType<typeof tenant>>, B: typeof A, outsider: User;
beforeAll(async () => {
  [A, B, outsider] = [await tenant(), await tenant(), await makeUser(null)];
});

describe("anonymous visitors", () => {
  it.each(TABLES)("cannot read or write %s", async (t) => {
    const r = await anon().from(t).select("*").limit(1);
    expect(r.error?.code).toBe("42501");
    const d = await anon().from(t).delete().neq("created_at" as never, "1970-01-01" as never);
    expect(d.error).not.toBeNull();
  });
  it("cannot call any database function", async () => {
    const db = anon();
    const calls = [
      db.rpc("create_lead", { p_business_id: A.b.id, p_idempotency_key: "x".repeat(12), p_customer_name: "x", p_email: "x@x.test", p_phone: "0400000000", p_description: "x" }),
      db.rpc("book_appointment", { p_business_id: A.b.id, p_lead_id: A.lead, p_service_id: A.s.id, p_start: at(3, "10:00"), p_end: at(3, "11:00") }),
      db.rpc("get_available_slots", { p_business_id: A.b.id, p_date: "2027-01-01", p_duration_minutes: 60 }),
      db.rpc("set_appointment_status", { p_appointment_id: A.appt, p_status: "cancelled" }),
      db.rpc("claim_event_deliveries"), db.rpc("claim_webhook", { p_event_id: "x".repeat(9), p_event_type: "x" }),
      db.rpc("check_rate_limit", { p_key: "x", p_limit: 1, p_window_seconds: 1 }), db.rpc("lock_conversation", { p_id: A.conversation, p_seconds: 1 }),
      db.rpc("dashboard_stats"), db.rpc("create_business", { p_name: "x", p_slug: "xx", p_timezone: "UTC", p_full_name: "x" }),
    ];
    for (const r of await Promise.all(calls)) expect(r.error?.code, JSON.stringify(r.data)).toBe("42501");
  });
});

describe("tenant isolation", () => {
  const readable: Table[] = ["profiles", "services", "leads", "lead_notes", "conversation_leads", "appointments", "outbox_events", "email_deliveries"];
  it.each(readable)("owner sees only own rows in %s", async (t) => {
    const rows = await must(A.owner.client.from(t).select("business_id" as "*")) as unknown as { business_id: string }[];
    if (t !== "email_deliveries") expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.business_id === A.b.id)).toBe(true);
  });
  it("owner sees only own business, conversations and messages", async () => {
    expect((await must(A.owner.client.from("businesses").select("id"))).map((r) => r.id)).toEqual([A.b.id]);
    expect((await must(A.owner.client.from("conversations").select("id"))).map((r) => r.id)).toEqual([A.conversation]);
    expect((await must(A.owner.client.from("messages").select("conversation_id"))).map((r) => r.conversation_id)).toEqual([A.conversation]);
  });
  it("cannot change another tenant's data", async () => {
    const db = A.owner.client;
    expect((await must(db.from("leads").update({ status: "lost" }).eq("id", B.lead).select("id")))).toEqual([]);
    expect((await must(db.from("services").update({ name: "hacked" }).eq("id", B.s.id).select("id")))).toEqual([]);
    expect((await must(db.from("services").delete().eq("id", B.s.id).select("id")))).toEqual([]);
    expect((await must(db.from("businesses").update({ name: "hacked" }).eq("id", B.b.id).select("id")))).toEqual([]);
    expect((await must(db.from("appointments").update({ notes: "x" }).eq("id", B.appt).select("id")))).toEqual([]);
    expect((await db.from("services").insert({ business_id: B.b.id, name: "x" })).error?.code).toBe("42501");
    expect((await db.from("lead_notes").insert({ business_id: B.b.id, lead_id: B.lead, author_id: A.owner.id, content: "x" })).error?.code).toBe("42501");
    // Own business id with another tenant's lead: stopped by the composite foreign key.
    expect((await db.from("lead_notes").insert({ business_id: A.b.id, lead_id: B.lead, author_id: A.owner.id, content: "x" })).error?.code).toBe("23503");
  });
  it("RPCs refuse other tenants", async () => {
    const db = A.owner.client;
    expect((await db.rpc("get_available_slots", { p_business_id: B.b.id, p_date: "2027-01-01", p_duration_minutes: 60 })).error?.message).toBe("forbidden");
    expect((await db.rpc("book_appointment", { p_business_id: B.b.id, p_lead_id: B.lead, p_service_id: B.s.id, p_start: at(3, "10:00"), p_end: at(3, "11:00") })).error?.message).toBe("forbidden");
    expect((await db.rpc("set_appointment_status", { p_appointment_id: B.appt, p_status: "cancelled" })).error?.message).toBe("appointment_not_found");
  });
  it("statistics count only the caller's leads", async () => {
    expect((await must(A.owner.client.rpc("dashboard_stats")) as { total: number; daily: unknown[] })).toMatchObject({ total: 1, new: 1, upcoming: 1 });
  });
  it("a signed-in user without a business sees nothing", async () => {
    for (const t of ["businesses", "leads", "appointments", "services", "profiles"] as const) expect(await must(outsider.client.from(t).select("*"))).toEqual([]);
    expect((await outsider.client.rpc("get_available_slots", { p_business_id: A.b.id, p_date: "2027-01-01", p_duration_minutes: 60 })).error?.message).toBe("forbidden");
  });
});

describe("roles and column restrictions", () => {
  it("staff can work leads but not configuration", async () => {
    const db = A.staff.client;
    expect((await must(db.from("leads").update({ status: "contacted" }).eq("id", A.lead).select("id")))).toHaveLength(1);
    expect((await db.from("lead_notes").insert({ business_id: A.b.id, lead_id: A.lead, author_id: A.staff.id, content: "ok" })).error).toBeNull();
    expect((await must(db.from("businesses").update({ name: "x" }).eq("id", A.b.id).select("id")))).toEqual([]);
    expect((await must(db.from("services").update({ name: "x" }).eq("id", A.s.id).select("id")))).toEqual([]);
    expect((await db.from("services").insert({ business_id: A.b.id, name: "x" })).error?.code).toBe("42501");
    expect((await must(db.from("services").delete().eq("id", A.s.id).select("id")))).toEqual([]);
    for (const t of ["outbox_events", "event_deliveries", "email_deliveries"] as const) expect(await must(db.from(t).select("id"))).toEqual([]);
  });
  it("nobody can escalate their role, move business, or impersonate a note author", async () => {
    for (const u of [A.staff, A.owner]) {
      expect((await u.client.from("profiles").update({ role: "owner" }).eq("id", u.id)).error?.code).toBe("42501");
      expect((await u.client.from("profiles").update({ business_id: B.b.id }).eq("id", u.id)).error?.code).toBe("42501");
    }
    expect((await outsider.client.from("profiles").insert({ id: outsider.id, business_id: A.b.id, email: outsider.email, role: "owner" })).error?.code).toBe("42501");
    expect((await A.staff.client.from("lead_notes").insert({ business_id: A.b.id, lead_id: A.lead, author_id: A.owner.id, content: "x" })).error?.code).toBe("42501");
    expect((await must(A.staff.client.from("profiles").update({ full_name: "x" }).eq("id", A.owner.id).select("id")))).toEqual([]);
  });
  it("protected columns and tables are unreachable even for owners", async () => {
    const db = A.owner.client;
    expect((await db.from("conversations").select("session_id")).error?.code).toBe("42501");
    expect((await db.from("leads").update({ email: "x@x.test" }).eq("id", A.lead)).error?.code).toBe("42501");
    expect((await db.from("appointments").update({ status: "confirmed" }).eq("id", A.appt)).error?.code).toBe("42501");
    expect((await db.from("businesses").update({ slug: "other" }).eq("id", A.b.id)).error?.code).toBe("42501");
    expect((await db.from("leads").insert({ business_id: A.b.id, customer_name: "x", email: "x@x.test", phone: "0400000", description: "x", idempotency_key: "x".repeat(12) })).error?.code).toBe("42501");
    for (const t of ["webhook_receipts", "rate_limits"] as const) expect((await db.from(t).select("*")).error?.code).toBe("42501");
    expect((await db.rpc("claim_event_deliveries")).error?.code).toBe("42501");
    expect((await db.rpc("create_lead", { p_business_id: A.b.id, p_idempotency_key: "x".repeat(12), p_customer_name: "x", p_email: "x@x.test", p_phone: "0400000000", p_description: "x" })).error?.code).toBe("42501");
  });
  it("create_business works once per confirmed user", async () => {
    const u = await makeUser(null);
    const args = { p_name: "Mine", p_slug: `mine-${u.id.slice(0, 8)}`, p_timezone: "Australia/Sydney", p_full_name: "Me" };
    const id = await must(u.client.rpc("create_business", args));
    expect((await must(u.client.from("profiles").select("role, business_id")))).toEqual([{ role: "owner", business_id: id }]);
    expect((await u.client.rpc("create_business", { ...args, p_slug: args.p_slug + "-2" })).error?.message).toBe("profile_exists");
    expect((await A.staff.client.rpc("create_business", { ...args, p_slug: args.p_slug + "-3" })).error?.message).toBe("profile_exists");
  });
});

describe("constraints", () => {
  it("reject invalid configuration", async () => {
    const bad = async (patch: object) => (await admin().from("businesses").update(patch).eq("id", B.b.id)).error?.code;
    expect(await bad({ timezone: "Mars/Base" })).toBe("23514");
    expect(await bad({ business_hours: { mon: [{ open: "17:00", close: "09:00" }] } })).toBe("23514");
    expect(await bad({ business_hours: { funday: [] } })).toBe("23514");
    expect(await bad({ business_hours: { mon: ["x"] } })).toBe("23514");
  });
});
