import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { CreateMessage } from "@/lib/anthropic/client";
import { AppError, fromDb } from "@/lib/errors";
import { titleCase } from "@/lib/utils/format";
import { toApiMessages } from "@/services/ai/history";
import { runReceptionist } from "@/services/ai/receptionist";
import type { Business, ChatMessage, Db, Message, Receipt } from "@/types";

export const CHAT_COOKIE = "chat_session";
export const MAX_CUSTOMER_MESSAGES = 60;
const LOCK_SECONDS = 150;

export const newSessionToken = () => randomBytes(32).toString("base64url");
export const isSessionToken = (t: string | undefined): t is string => Boolean(t && /^[A-Za-z0-9_-]{43}$/.test(t));
/** Only the hash is stored, so database access does not reveal usable session tokens. */
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function findConversation(db: Db, businessId: string, token: string) {
  const { data, error } = await db.from("conversations").select("id, status").eq("business_id", businessId).eq("session_id", hashToken(token)).maybeSingle();
  if (error) throw fromDb(error);
  return data;
}

async function openConversation(db: Db, businessId: string, token: string) {
  const { error } = await db.from("conversations")
    .upsert({ business_id: businessId, session_id: hashToken(token) }, { onConflict: "business_id,session_id", ignoreDuplicates: true });
  if (error) throw fromDb(error);
  return (await findConversation(db, businessId, token))!;
}

export async function closeConversation(db: Db, businessId: string, token: string) {
  const { error } = await db.from("conversations").update({ status: "closed" }).eq("business_id", businessId).eq("session_id", hashToken(token));
  if (error) throw fromDb(error);
}

async function rows(db: Db, conversationId: string): Promise<Message[]> {
  const { data, error } = await db.from("messages").select("*").eq("conversation_id", conversationId).order("seq").limit(1000);
  if (error) throw fromDb(error);
  return data;
}

/** Customer-visible transcript. Tool rows become receipts on the next assistant message. */
export function toChatMessages(list: Message[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  let pending: Receipt[] = [];
  let times: string[] = [];
  for (const m of list) {
    if (m.role === "tool") {
      const r = m.tool_result as Record<string, unknown> | null;
      if (r?.ok === true && m.tool_name === "create_lead" && !r.already_submitted) {
        pending.push({ type: "lead", reference: String(r.reference), status: "Enquiry submitted" });
      }
      if (r?.ok === true && m.tool_name === "book_appointment" && !r.already_booked) {
        pending.push({ type: "appointment", reference: String(r.reference), status: `Appointment ${titleCase(String(r.status)).toLowerCase()}`, detail: String(r.when) });
      }
      if (m.tool_name === "check_availability") {
        const list = (v: unknown) => (Array.isArray(v) ? (v as { label: string }[]).map((x) => x.label) : []);
        times = r?.ok === true ? [...list(r.slots), ...(list(r.slots).length ? [] : list(r.next_available))].slice(0, 8) : [];
      } else if (m.tool_name === "book_appointment") times = [];
      continue;
    }
    out.push({
      id: m.id, role: m.role as "user" | "assistant", content: m.content, createdAt: m.created_at,
      ...(m.role === "assistant" && pending.length ? { receipts: pending } : {}),
      ...(m.role === "assistant" && times.length ? { times } : {}),
    });
    if (m.role === "assistant") {
      pending = [];
      times = [];
    }
  }
  return out;
}

export async function transcript(db: Db, businessId: string, token: string): Promise<ChatMessage[]> {
  const c = await findConversation(db, businessId, token);
  return c && c.status === "active" ? toChatMessages(await rows(db, c.id)) : [];
}

/** Handles one customer message. Idempotent on clientMessageId; one message at a time per conversation. */
export async function handleMessage(
  db: Db,
  business: Business,
  token: string,
  input: { message: string; clientMessageId: string },
  deps: { create?: CreateMessage } = {},
): Promise<ChatMessage[]> {
  const conversation = await openConversation(db, business.id, token);
  if (conversation.status !== "active") throw new AppError("conversation_closed", 409, "This conversation has ended. Please start a new one.");

  const { data: locked, error: lockError } = await db.rpc("lock_conversation", { p_id: conversation.id, p_seconds: LOCK_SECONDS });
  if (lockError) throw fromDb(lockError);
  if (!locked) throw new AppError("busy", 409, "Still replying to your last message. Please wait a moment.");

  try {
    let list = await rows(db, conversation.id);
    let index = list.findIndex((m) => m.client_message_id === input.clientMessageId);
    if (index === -1) {
      if (list.filter((m) => m.role === "user").length >= MAX_CUSTOMER_MESSAGES) {
        throw new AppError("conversation_full", 409, "This conversation has reached its limit. Please start a new one.");
      }
      const { error } = await db.from("messages").insert({ conversation_id: conversation.id, role: "user", content: input.message, client_message_id: input.clientMessageId });
      if (error) throw fromDb(error);
      list = await rows(db, conversation.id);
      index = list.findIndex((m) => m.client_message_id === input.clientMessageId);
    } else if (list.slice(index + 1).at(-1)?.role === "assistant") {
      // Retried after the reply was already produced.
      return toChatMessages(list.slice(index + 1));
    }

    const save = async (row: Partial<Omit<Message, "seq">> & { role: string }) => {
      const { error } = await db.from("messages").insert({ conversation_id: conversation.id, ...row });
      if (error) throw fromDb(error);
    };
    await runReceptionist(
      business,
      toApiMessages(list),
      { db, business, conversationId: conversation.id, customerText: list.filter((m) => m.role === "user").map((m) => m.content) },
      {
        create: deps.create,
        onText: (text) => save({ role: "assistant", content: text.slice(0, 20_000) }),
        onTool: (c) => save({
          role: "tool", tool_name: c.name, tool_use_id: c.id,
          tool_input: c.input as Message["tool_input"], tool_result: c.result as Message["tool_result"],
        }),
      },
    );
    return toChatMessages((await rows(db, conversation.id)).slice(index + 1));
  } finally {
    await db.from("conversations").update({ locked_until: null }).eq("id", conversation.id);
  }
}

// Dashboard -------------------------------------------------------------------
export async function listConversations(db: Db, businessId: string, page = 1, size = 25) {
  const { data, error, count } = await db.from("conversations")
    .select("id, status, created_at, updated_at, lead_id, leads!conversations_lead_id_business_id_fkey(customer_name), messages(content, role)", { count: "exact" })
    .neq("messages.role", "tool").order("seq", { referencedTable: "messages", ascending: false }).limit(1, { referencedTable: "messages" })
    .eq("business_id", businessId).order("updated_at", { ascending: false }).range((page - 1) * size, page * size - 1);
  if (error) throw fromDb(error);
  return { conversations: data, total: count ?? 0 };
}

/** RLS limits this to the caller's business. */
export async function conversationMessages(db: Db, conversationId: string) {
  return rows(db, conversationId);
}
