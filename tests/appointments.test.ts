import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyPreference, findSlots, slotsOn } from "@/services/availability";
import { bookAppointment, setAppointmentStatus } from "@/services/appointments";
import type { Business, Service } from "@/types";
import { admin, at, dayIn, everyDay, makeBusiness, makeConversation, makeLead, makeService, makeUser, must } from "./helpers";

let pool: pg.Pool;
beforeAll(() => { pool = new pg.Pool({ connectionString: process.env.TEST_DB_URL, max: 20 }); });
afterAll(() => pool.end());

async function world(patch: Partial<Business> = {}, svc: Partial<Service> = {}) {
  const b = await makeBusiness(patch);
  return { b, s: await makeService(b.id, svc) };
}
const book = (b: Business, s: Service, leadId: string, start: string, end: string, conversationId?: string) =>
  bookAppointment(admin(), b.id, { leadId, serviceId: s.id, start, end, conversationId });
const local = (b: Business, iso: string) => DateTime.fromISO(iso, { zone: b.timezone }).toFormat("HH:mm");

describe("availability", () => {
  it("lists slots inside opening hours in the business timezone", async () => {
    const { b } = await world();
    const slots = await slotsOn(admin(), b, dayIn(2), 60);
    expect(slots.map((x) => local(b, x.start))).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"]);
  });
  it("respects duration, split shifts, closed days and closed dates", async () => {
    const { b } = await world({ business_hours: { ...everyDay(), ...Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, [{ open: "09:00", close: "11:00" }, { open: "13:00", close: "15:30" }]])) } });
    expect((await slotsOn(admin(), b, dayIn(2), 120)).map((x) => local(b, x.start))).toEqual(["09:00", "13:00"]);
    const { b: c } = await world({ closed_dates: [dayIn(2)] });
    expect(await slotsOn(admin(), c, dayIn(2), 60)).toEqual([]);
    const { b: d } = await world({ business_hours: {} });
    expect(await slotsOn(admin(), d, dayIn(2), 60)).toEqual([]);
  });
  it("hides held and confirmed times, applies the buffer, and frees cancelled times", async () => {
    const { b, s } = await world({ buffer_minutes: 30 });
    const a = await book(b, s, await makeLead(b.id), at(3, "12:00"), at(3, "13:00"));
    const times = async () => (await slotsOn(admin(), b, dayIn(3), 60)).map((x) => local(b, x.start));
    expect(await times()).toEqual(["09:00", "10:00", "14:00", "15:00", "16:00"]);
    await admin().from("appointments").update({ status: "cancelled" }).eq("id", a.id);
    expect(await times()).toContain("12:00");
  });
  it("applies minimum notice, the booking horizon and never offers the past", async () => {
    const { b } = await world({ min_notice_minutes: 4320, max_advance_days: 5 });
    expect(await slotsOn(admin(), b, dayIn(1), 60)).toEqual([]);
    expect((await slotsOn(admin(), b, dayIn(5), 60)).length).toBeGreaterThan(0);
    expect(await slotsOn(admin(), b, dayIn(6), 60)).toEqual([]);
    expect(await slotsOn(admin(), b, "2020-01-06", 60)).toEqual([]);
  });
  it("handles daylight-saving transitions", async () => {
    // Evaluate the rule at a fixed "now" either side of Sydney's 2027-10-03 02:00 -> 03:00 jump.
    const { b } = await world({ business_hours: everyDay("00:00", "06:00"), max_advance_days: 365 });
    const q = (s: string, e: string) => pool.query(
      "select private.slot_problem(b, $2, $3, '2027-10-01T00:00Z') as p from public.businesses b where id=$1", [b.id, s, e]).then((r) => r.rows[0].p);
    expect(await q("2027-10-02T15:30:00Z", "2027-10-02T16:30:00Z")).toBeNull(); // 01:30 +10 -> 03:30 +11, still one real hour
    expect(await q("2027-10-02T18:30:00Z", "2027-10-02T19:30:00Z")).toBe("outside_hours"); // 05:30 -> 06:30 local
  });
  it("narrows by preference and offers alternatives when a day is full", async () => {
    const { b, s } = await world({ closed_dates: [dayIn(2)] });
    const none = await findSlots(admin(), b, { serviceId: s.id, date: dayIn(2) });
    expect(none.slots).toEqual([]);
    expect(none.alternatives.length).toBeGreaterThan(0);
    const am = await findSlots(admin(), b, { serviceId: s.id, date: dayIn(3), preferred: "morning" });
    expect(am.slots.every((x) => Number(local(b, x.start).slice(0, 2)) < 12)).toBe(true);
    const exact = await findSlots(admin(), b, { serviceId: s.id, date: dayIn(3), preferred: "14:00" });
    expect(exact.matchesPreference).toBe(true);
    const eve = await findSlots(admin(), b, { serviceId: s.id, date: dayIn(3), preferred: "evening" });
    expect(eve.matchesPreference).toBe(false);
    expect(applyPreference([], "any", b.timezone)).toEqual({ slots: [], matches: false });
    await expect(findSlots(admin(), b, { serviceId: randomUUID(), date: dayIn(3) })).rejects.toMatchObject({ code: "service_not_found" });
  });
});

describe("booking", () => {
  it("holds a requested slot and emits one event; instant mode confirms", async () => {
    const { b, s } = await world();
    const r = await book(b, s, await makeLead(b.id), at(2, "10:00"), at(2, "11:00"));
    expect(r.status).toBe("requested");
    expect((await must(admin().from("outbox_events").select("event_type").eq("aggregate_id", r.id))).map((e) => e.event_type)).toEqual(["appointment.requested"]);
    const i = await world({ booking_mode: "instant" });
    expect((await book(i.b, i.s, await makeLead(i.b.id), at(2, "10:00"), at(2, "11:00"))).status).toBe("confirmed");
  });
  it("is idempotent for the same booking", async () => {
    const { b, s } = await world();
    const lead = await makeLead(b.id);
    const a = await book(b, s, lead, at(2, "10:00"), at(2, "11:00"));
    expect(await book(b, s, lead, at(2, "10:00"), at(2, "11:00"))).toEqual({ id: a.id, status: "requested", duplicate: true });
  });
  it("rejects overlaps but allows back-to-back", async () => {
    const { b, s } = await world();
    await book(b, s, await makeLead(b.id), at(2, "10:00"), at(2, "11:00"));
    await expect(book(b, s, await makeLead(b.id), at(2, "10:30"), at(2, "11:30"))).rejects.toMatchObject({ code: "slot_taken", status: 409 });
    expect((await book(b, s, await makeLead(b.id), at(2, "11:00"), at(2, "12:00"))).duplicate).toBe(false);
  });
  it("lets exactly one of 12 concurrent customers win a slot", async () => {
    const { b, s } = await world();
    const leads = await Promise.all(Array.from({ length: 12 }, () => makeLead(b.id)));
    const rs = await Promise.allSettled(leads.map((l) => book(b, s, l, at(4, "10:00"), at(4, "11:00"))));
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of rs) if (r.status === "rejected") expect(r.reason.code).toBe("slot_taken");
    expect(await must(admin().from("appointments").select("id").eq("business_id", b.id))).toHaveLength(1);
  });
  it("is protected by the exclusion constraint even when the function is bypassed", async () => {
    const { b, s } = await world();
    const leads = await Promise.all(Array.from({ length: 8 }, () => makeLead(b.id)));
    const rs = await Promise.allSettled(leads.map((l) => pool.query(
      "insert into public.appointments(business_id,lead_id,service_id,scheduled_start,scheduled_end,status) values($1,$2,$3,$4,$5,'confirmed')",
      [b.id, l, s.id, at(4, "10:00"), at(4, "11:00")])));
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of rs) if (r.status === "rejected") expect(["23P01", "40P01"]).toContain(r.reason.code);
  });
  it("rejects closed times, short slots, the past and bad ranges", async () => {
    const { b, s } = await world();
    const l = await makeLead(b.id);
    const code = (st: string, en: string) => book(b, s, l, st, en).then(() => "ok", (e) => e.code);
    expect(await code(at(2, "07:00"), at(2, "08:00"))).toBe("outside_hours");
    expect(await code(at(2, "16:30"), at(2, "17:30"))).toBe("outside_hours");
    expect(await code(at(2, "10:00"), at(2, "10:30"))).toBe("duration_too_short");
    expect(await code(at(-2, "10:00"), at(-2, "11:00"))).toBe("too_soon");
    expect(await code(at(2, "11:00"), at(2, "10:00"))).toBe("invalid_range");
    expect(await code(at(90, "10:00"), at(90, "11:00"))).toBe("too_far_ahead");
  });
  it("rejects leads and services from other businesses", async () => {
    const x = await world(), y = await world();
    await expect(book(x.b, x.s, await makeLead(y.b.id), at(2, "10:00"), at(2, "11:00"))).rejects.toMatchObject({ code: "lead_not_found" });
    await expect(book(x.b, y.s, await makeLead(x.b.id), at(2, "10:00"), at(2, "11:00"))).rejects.toMatchObject({ code: "service_not_found" });
  });
  it("in chat: only the conversation's own lead, one upcoming slot, exact duration", async () => {
    const { b, s } = await world();
    const lead = await makeLead(b.id), c = await makeConversation(b.id);
    await expect(book(b, s, lead, at(2, "10:00"), at(2, "11:00"), c)).rejects.toMatchObject({ code: "lead_not_found" });
    await must(admin().from("conversation_leads").insert({ conversation_id: c, lead_id: lead, business_id: b.id }).select());
    await expect(book(b, s, lead, at(2, "10:00"), at(2, "14:00"), c)).rejects.toMatchObject({ code: "duration_too_long" });
    await book(b, s, lead, at(2, "10:00"), at(2, "11:00"), c);
    await expect(book(b, s, lead, at(2, "12:00"), at(2, "13:00"), c)).rejects.toMatchObject({ code: "lead_already_booked" });
  });
});

describe("status changes", () => {
  it("allows only valid transitions, emits events, and cancelling frees the slot", async () => {
    const { b, s } = await world();
    const { client } = await makeUser(b.id, "staff");
    const a = await book(b, s, await makeLead(b.id), at(2, "10:00"), at(2, "11:00"));
    await expect(setAppointmentStatus(client, a.id, "completed")).rejects.toMatchObject({ code: "invalid_transition" });
    await setAppointmentStatus(client, a.id, "confirmed");
    await setAppointmentStatus(client, a.id, "confirmed"); // no-op
    await setAppointmentStatus(client, a.id, "cancelled");
    await expect(setAppointmentStatus(client, a.id, "confirmed")).rejects.toMatchObject({ code: "invalid_transition" });
    const types = (await must(admin().from("outbox_events").select("event_type").eq("aggregate_id", a.id))).map((e) => e.event_type).sort();
    expect(types).toEqual(["appointment.cancelled", "appointment.confirmed", "appointment.requested"]);
    await book(b, s, await makeLead(b.id), at(2, "10:00"), at(2, "11:00"));
  });
  it("is refused for another business", async () => {
    const { b, s } = await world();
    const a = await book(b, s, await makeLead(b.id), at(2, "10:00"), at(2, "11:00"));
    const { client } = await makeUser((await makeBusiness()).id);
    await expect(setAppointmentStatus(client, a.id, "cancelled")).rejects.toMatchObject({ code: "appointment_not_found" });
  });
});
