import "server-only";
import { AppError, fromDb, notFound } from "@/lib/errors";
import { leadInput, type LeadInput, type LeadQuery } from "@/lib/validation";
import type { Db, LeadStatus } from "@/types";

export const PAGE_SIZE = 25;

/** Idempotent. Requires the service-role client (create_lead is not callable by users). */
export async function createLead(
  db: Db,
  businessId: string,
  input: LeadInput,
  opts: { idempotencyKey: string; source: string; conversationId?: string },
): Promise<{ leadId: string; duplicate: boolean }> {
  const v = leadInput.parse(input);
  const { data, error } = await db.rpc("create_lead", {
    p_business_id: businessId,
    p_idempotency_key: opts.idempotencyKey,
    p_customer_name: v.customer_name,
    p_email: v.email,
    p_phone: v.phone,
    p_description: v.description,
    p_service_id: v.service_id ?? undefined,
    p_address: v.address ?? undefined,
    p_qualification: v.qualification ?? {},
    p_source: opts.source,
    p_conversation_id: opts.conversationId,
  });
  if (error) throw fromDb(error);
  const row = data[0];
  if (!row) throw new AppError("internal_error", 500, "The enquiry could not be saved.");
  return { leadId: row.lead_id, duplicate: row.duplicate };
}

/** Neutralises characters with meaning in PostgREST filters and LIKE patterns. */
const searchTerm = (q: string) => q.replace(/[%_\\,()"'*:]/g, " ").replace(/\s+/g, " ").trim();

export async function listLeads(db: Db, businessId: string, q: LeadQuery) {
  let query = db.from("leads").select("*, services(name)", { count: "exact" }).eq("business_id", businessId);
  if (q.status) query = query.eq("status", q.status);
  if (q.service) query = query.eq("service_id", q.service);
  const term = q.q ? searchTerm(q.q) : "";
  if (term) query = query.or(["customer_name", "email", "phone", "description"].map((c) => `${c}.ilike."%${term}%"`).join(","));
  const { data, error, count } = await query
    .order("created_at", { ascending: q.sort === "oldest" })
    .range((q.page - 1) * PAGE_SIZE, q.page * PAGE_SIZE - 1);
  if (error) {
    if (error.code === "PGRST103") return { leads: [], total: count ?? 0 }; // page beyond the end
    throw fromDb(error);
  }
  return { leads: data, total: count ?? 0 };
}

export async function getLead(db: Db, businessId: string, id: string) {
  const { data: lead, error } = await db.from("leads").select("*, services(id, name)").eq("id", id).eq("business_id", businessId).maybeSingle();
  if (error) throw fromDb(error);
  if (!lead) throw notFound("Lead");
  const [notes, links, appointments] = await Promise.all([
    db.from("lead_notes").select("id, content, created_at, profiles(full_name)").eq("lead_id", id).order("created_at", { ascending: false }),
    db.from("conversation_leads").select("conversation_id, created_at").eq("lead_id", id).order("created_at"),
    db.from("appointments").select("*, services(name)").eq("lead_id", id).order("scheduled_start", { ascending: false }),
  ]);
  for (const r of [notes, links, appointments]) if (r.error) throw fromDb(r.error);
  return { lead, notes: notes.data!, conversationIds: links.data!.map((l) => l.conversation_id), appointments: appointments.data! };
}

export async function updateLeadStatus(db: Db, businessId: string, id: string, status: LeadStatus) {
  const { data, error } = await db.from("leads").update({ status }).eq("id", id).eq("business_id", businessId).select().maybeSingle();
  if (error) throw fromDb(error);
  if (!data) throw notFound("Lead");
  return data;
}

export async function addNote(db: Db, businessId: string, leadId: string, authorId: string, content: string) {
  const { data, error } = await db.from("lead_notes").insert({ business_id: businessId, lead_id: leadId, author_id: authorId, content }).select().single();
  if (error?.code === "23503") throw notFound("Lead");
  if (error) throw fromDb(error);
  return data;
}
