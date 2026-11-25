import type Anthropic from "@anthropic-ai/sdk";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { modelOptions, type CreateParams } from "@/lib/anthropic/client";
import { toApiMessages } from "@/services/ai/history";
import { FALLBACK_REPLY, MAX_TOOL_ITERATIONS } from "@/services/ai/receptionist";
import { executeTool, toolDefinitions, verifyCustomerDetails, type ToolContext } from "@/services/ai/tools";
import { handleMessage, newSessionToken, transcript } from "@/services/chat";
import { dispatchOutbox } from "@/services/events";
import type { Business, Service } from "@/types";
import { admin, at, dayIn, makeBusiness, makeConversation, makeLead, makeService, must } from "./helpers";

type Msg = Anthropic.Beta.Messages.BetaMessage;
const reply = (stop: Msg["stop_reason"], content: object[]): Msg =>
  ({ id: "m", type: "message", role: "assistant", model: "test", stop_reason: stop, content, usage: { input_tokens: 1, output_tokens: 1 } }) as unknown as Msg;
const say = (text: string) => reply("end_turn", [{ type: "text", text }]);
const call = (name: string, input: object, extra: object[] = []) => reply("tool_use", [...extra, { type: "tool_use", id: `tu_${randomUUID()}`, name, input }]);

/** Plays scripted model turns; each may inspect the request it receives. */
function script(...steps: (Msg | ((p: CreateParams) => Msg))[]) {
  const requests: CreateParams[] = [];
  return { requests, create: async (p: CreateParams) => {
    requests.push(structuredClone(p));
    const s = steps[Math.min(requests.length - 1, steps.length - 1)]!;
    return typeof s === "function" ? s(p) : s;
  } };
}
const lastResult = (p: CreateParams) => JSON.parse((p.messages.at(-1)!.content as { content: string }[]).at(-1)!.content);

let b: Business, s: Service, token: string;
beforeEach(async () => {
  b = await makeBusiness();
  s = await makeService(b.id, { name: "Drain clearing", price_from: 180, price_to: 420 });
  token = newSessionToken();
});
const send = (message: string, create: ReturnType<typeof script>["create"], clientMessageId = randomUUID()) =>
  handleMessage(admin(), b, token, { message, clientMessageId }, { create });

describe("tools", () => {
  const ctx = async (text: string[] = []): Promise<ToolContext> => ({ db: admin(), business: b, conversationId: await makeConversation(b.id), customerText: text });
  it("exposes exactly the four tools as JSON schemas", () => {
    expect(toolDefinitions.map((t) => t.name)).toEqual(["get_services", "create_lead", "check_availability", "book_appointment"]);
    for (const t of toolDefinitions) expect(t.input_schema.type).toBe("object");
    expect(toolDefinitions[1]!.input_schema.required).toEqual(expect.arrayContaining(["customer_name", "email", "phone", "description"]));
  });
  it("get_services returns database services only", async () => {
    await makeService(b.id, { active: false });
    expect(await executeTool("get_services", {}, await ctx())).toMatchObject({ ok: true, services: [{ service_id: s.id, name: "Drain clearing", price: "$180 to $420" }] });
  });
  it("rejects unknown tools and invalid arguments without running anything", async () => {
    const c = await ctx();
    expect(await executeTool("drop_tables", {}, c)).toMatchObject({ ok: false, error: "unknown_tool" });
    expect(await executeTool("constructor", {}, c)).toMatchObject({ ok: false, error: "unknown_tool" });
    expect(await executeTool("check_availability", { service_id: "x", date: "tomorrow" }, c)).toMatchObject({ ok: false, error: "invalid_arguments" });
    expect(await executeTool("book_appointment", null, c)).toMatchObject({ ok: false, error: "invalid_arguments" });
  });
  it("create_lead refuses contact details the customer never typed", async () => {
    const r = await executeTool("create_lead", { customer_name: "Jo Kim", email: "jo@x.test", phone: "0400111222", description: "Blocked drain" }, await ctx(["hi I'm Jo, 0400 111 222"]));
    expect(r).toMatchObject({ ok: false, error: "unverified_details" });
    expect(await must(admin().from("leads").select("id").eq("business_id", b.id))).toEqual([]);
    const ok = { customer_name: "Jo Kim", email: "jo@x.test", phone: "+61400111222" };
    expect(verifyCustomerDetails(ok, ["I'm jo", "JO@X.test", "0400 111 222"])).toBeNull();
    expect(verifyCustomerDetails({ ...ok, phone: "0499999999" }, ["jo jo@x.test 0400111222"])).toMatch(/phone/);
    expect(verifyCustomerDetails({ ...ok, customer_name: "Sam" }, ["jo@x.test 0400111222"])).toMatch(/name/);
  });
  it("book_appointment cannot use a lead from outside the conversation", async () => {
    const r = await executeTool("book_appointment", { lead_id: await makeLead(b.id), service_id: s.id, start: at(2, "10:00"), end: at(2, "11:00") }, await ctx());
    expect(r).toMatchObject({ ok: false, error: "lead_not_found" });
  });
  it("hides internal errors", async () => {
    const broken = { ...(await ctx()), business: { ...b, id: "not-a-uuid" } };
    const r = await executeTool("get_services", {}, broken);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(/uuid|syntax|postgres/i);
  });
});

describe("conversation", () => {
  it("runs enquiry, availability and booking end to end with real records", async () => {
    await send("What do you charge?", script(call("get_services", {}), (p) => say(`It is ${lastResult(p).services[0].price}.`)).create);
    const details = script(
      call("create_lead", { customer_name: "Jo Kim", email: "jo@x.test", phone: "0400111222", description: "Blocked drain", service_id: s.id, qualification: { urgency: "soon" } }, [{ type: "thinking", thinking: "", signature: "sig" }]),
      (p) => { expect(lastResult(p).ok).toBe(true); return say("Your enquiry is in."); },
    );
    const r = await send("Jo Kim, jo@x.test, 0400 111 222. Blocked drain.", details.create);
    expect(r.at(-1)!.receipts).toMatchObject([{ type: "lead", status: "Enquiry submitted" }]);
    // Within a turn thinking is passed back untouched.
    expect(JSON.stringify(details.requests[1]!.messages)).toContain('"signature":"sig"');

    let lead = "", offered = "";
    const bookTurn = script(
      (p) => { // the lead id survives from the stored tool result; thinking does not
        const all = JSON.stringify(p.messages);
        expect(all).not.toContain('"thinking"');
        lead = /\\"lead_id\\":\\"([0-9a-f-]{36})/.exec(all)![1]!;
        return call("check_availability", { service_id: s.id, date: dayIn(2), preferred_time: "morning" });
      },
      (p) => { const slot = lastResult(p).slots[0]; offered = slot.label; return call("book_appointment", { lead_id: lead, service_id: s.id, start: slot.start, end: slot.end }); },
      (p) => { expect(lastResult(p)).toMatchObject({ ok: true, status: "requested" }); return say("We are holding that time."); },
    );
    const done = await send("Book me in the morning please", bookTurn.create);
    expect(offered).not.toBe("");
    expect(done.at(-1)!.times).toBeUndefined();
    expect(done.at(-1)!.receipts).toMatchObject([{ type: "appointment", status: "Appointment requested" }]);

    const leads = await must(admin().from("leads").select("id, customer_name, qualification_data").eq("business_id", b.id));
    expect(leads).toMatchObject([{ id: lead, customer_name: "Jo Kim", qualification_data: { urgency: "soon" } }]);
    expect(await must(admin().from("appointments").select("status").eq("lead_id", lead))).toEqual([{ status: "requested" }]);
    expect((await transcript(admin(), b.id, token)).filter((m) => m.role === "user")).toHaveLength(3);
    const tools = await must(admin().from("messages").select("tool_name, conversations!inner(business_id)").eq("conversations.business_id", b.id).eq("role", "tool").order("seq"));
    expect(tools.map((t) => t.tool_name)).toEqual(["get_services", "create_lead", "check_availability", "book_appointment"]);
    expect(await dispatchOutbox({ businessId: b.id, email: null, n8n: null })).toMatchObject({ skipped: 4 });
  });

  it("offers selectable times only from availability results, and drops them once booked", async () => {
    const r = script(call("check_availability", { service_id: s.id, date: dayIn(2) }), (p) => say(`Try ${lastResult(p).slots[0].label}`));
    const out = await send("When are you free?", r.create);
    expect(out.at(-1)!.times).toHaveLength(8);
    expect((await send("thanks", script(say("No problem")).create)).at(-1)!.times).toBeUndefined();
  });

  it("creates one lead when the model calls create_lead twice", async () => {
    const lead = { customer_name: "Jo", email: "jo@x.test", phone: "0400111222", description: "Drain", service_id: s.id };
    const r = script(call("create_lead", lead), call("create_lead", { ...lead, description: "Blocked drain again" }), (p) => { expect(lastResult(p).already_submitted).toBe(true); return say("Done."); });
    const out = await send("Jo jo@x.test 0400111222", r.create);
    expect(out.at(-1)!.receipts).toHaveLength(1);
    expect(await must(admin().from("leads").select("id").eq("business_id", b.id))).toHaveLength(1);
  });

  it("produces no receipt when a tool fails, whatever the model says", async () => {
    const out = await send("Book it", script(call("book_appointment", { lead_id: randomUUID(), service_id: s.id, start: at(2, "10:00"), end: at(2, "11:00") }), say("You're booked!")).create);
    expect(out.at(-1)!.receipts).toBeUndefined();
    expect(await must(admin().from("appointments").select("id").eq("business_id", b.id))).toEqual([]);
  });

  it("stops after the iteration limit and forbids tools on the last pass", async () => {
    const r = script((p) => ((p.tool_choice as { type?: string } | undefined)?.type === "none" ? say("Let me pass this on.") : call("get_services", {})));
    const out = await send("loop", r.create);
    expect(r.requests).toHaveLength(MAX_TOOL_ITERATIONS + 1);
    expect(out.at(-1)!.content).toBe("Let me pass this on.");
  });

  it("falls back on refusals, empty replies and ignores truncated tool calls", async () => {
    expect((await send("x", script(reply("refusal", [])).create)).at(-1)!.content).toBe(FALLBACK_REPLY);
    expect((await send("x", script(reply("end_turn", [])).create)).at(-1)!.content).toBe(FALLBACK_REPLY);
    const cut = reply("max_tokens", [{ type: "tool_use", id: "t", name: "create_lead", input: {} }]);
    expect((await send("x", script(cut).create)).at(-1)!.content).toBe(FALLBACK_REPLY);
  });

  it("is idempotent per client message and resumes after an API failure", async () => {
    const id = randomUUID();
    await expect(send("Hello", async () => { throw new Error("overloaded"); }, id)).rejects.toThrow();
    const r = script(say("Hi there"));
    expect((await send("Hello", r.create, id)).map((m) => m.content)).toEqual(["Hi there"]);
    expect((await send("Hello", r.create, id)).map((m) => m.content)).toEqual(["Hi there"]);
    expect(r.requests).toHaveLength(1);
    expect(await transcript(admin(), b.id, token)).toHaveLength(2);
  });

  it("handles one message at a time", async () => {
    const slow = async () => { await new Promise((r) => setTimeout(r, 600)); return say("ok"); };
    const rs = await Promise.allSettled([send("a", slow), send("b", slow)]);
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((rs.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.code).toBe("busy");
  });

  it("isolates visitors and businesses by session token", async () => {
    await send("secret", script(say("ok")).create);
    expect(await transcript(admin(), b.id, newSessionToken())).toEqual([]);
    expect(await transcript(admin(), (await makeBusiness()).id, token)).toEqual([]);
    const stored = await must(admin().from("conversations").select("session_id").eq("business_id", b.id));
    expect(stored[0]!.session_id).not.toContain(token);
  });
});

describe("request shape", () => {
  it("rebuilds alternating messages with paired tool results", () => {
    const tool = (id: string) => ({ role: "tool", content: "", tool_name: "get_services", tool_use_id: id, tool_input: {}, tool_result: { ok: false } });
    const text = (role: string, content: string) => ({ role, content, tool_name: null, tool_use_id: null, tool_input: null, tool_result: null });
    const m = toApiMessages([text("user", "a"), text("assistant", "checking"), tool("1"), tool("2"), text("assistant", "done"), text("user", "b"), text("user", "c")]);
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    expect(m[1]!.content).toHaveLength(3);
    expect(m[2]!.content).toMatchObject([{ tool_use_id: "1", is_error: true }, { tool_use_id: "2" }]);
    expect(m[4]!.content).toHaveLength(2);
  });
  it("gates model features by family", () => {
    expect(modelOptions("claude-opus-5-5")).toMatchObject({ thinking: { type: "adaptive" }, fallbacks: "default" });
    expect(modelOptions("claude-haiku-5-5")).not.toHaveProperty("fallbacks");
    expect(modelOptions("claude-haiku-4-5")).toEqual({});
  });
});
