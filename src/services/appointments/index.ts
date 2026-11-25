import "server-only";
import { AppError, fromDb, notFound } from "@/lib/errors";
import type { AppointmentStatus, Db } from "@/types";

interface BookingInput {
  leadId: string;
  serviceId: string;
  start: string;
  end: string;
  /** Set for chat bookings: the lead must belong to this conversation. */
  conversationId?: string;
  notes?: string;
}

/** Atomic in Postgres: re-checks availability under a row lock, with an exclusion constraint behind it. */
export async function bookAppointment(db: Db, businessId: string, b: BookingInput) {
  const { data, error } = await db.rpc("book_appointment", {
    p_business_id: businessId,
    p_lead_id: b.leadId,
    p_service_id: b.serviceId,
    p_start: b.start,
    p_end: b.end,
    p_conversation_id: b.conversationId,
    p_notes: b.notes ?? "",
  });
  if (error) throw fromDb(error);
  const row = data[0];
  if (!row) throw new AppError("internal_error", 500, "The appointment could not be saved.");
  return { id: row.appointment_id, status: row.appointment_status, duplicate: row.duplicate };
}

const DETAIL = "*, services(name), leads(id, customer_name, email, phone, address)" as const;

export async function listAppointments(
  db: Db,
  businessId: string,
  q: { status?: AppointmentStatus; from?: string; to?: string; lead?: string; descending?: boolean; limit?: number } = {},
) {
  let query = db.from("appointments").select(DETAIL).eq("business_id", businessId);
  if (q.status) query = query.eq("status", q.status);
  if (q.lead) query = query.eq("lead_id", q.lead);
  if (q.from) query = query.gte("scheduled_start", q.from);
  if (q.to) query = query.lt("scheduled_start", q.to);
  const { data, error } = await query.order("scheduled_start", { ascending: !q.descending }).limit(q.limit ?? 200);
  if (error) throw fromDb(error);
  return data;
}
export type AppointmentDetail = Awaited<ReturnType<typeof listAppointments>>[number];

export async function getAppointment(db: Db, businessId: string, id: string) {
  const { data, error } = await db.from("appointments").select(DETAIL).eq("id", id).eq("business_id", businessId).maybeSingle();
  if (error) throw fromDb(error);
  if (!data) throw notFound("Appointment");
  return data;
}

export async function setAppointmentStatus(db: Db, id: string, status: "confirmed" | "completed" | "cancelled") {
  const { error } = await db.rpc("set_appointment_status", { p_appointment_id: id, p_status: status });
  if (error) throw fromDb(error);
}

export async function setAppointmentNotes(db: Db, businessId: string, id: string, notes: string) {
  const { data, error } = await db.from("appointments").update({ notes }).eq("id", id).eq("business_id", businessId).select("id");
  if (error) throw fromDb(error);
  if (!data.length) throw notFound("Appointment");
}
