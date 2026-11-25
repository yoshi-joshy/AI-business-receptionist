import { after } from "next/server";
import { body, ok, query, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { appointmentCreate, appointmentQuery } from "@/lib/validation";
import { bookAppointment, listAppointments } from "@/services/appointments";
import { dispatchQuietly } from "@/services/events";

export const GET = route(async (req) => {
  const { db, business } = await apiSession();
  return ok({ appointments: await listAppointments(db, business.id, query(req, appointmentQuery)) });
});

export const POST = route(async (req) => {
  const { db, business } = await apiSession();
  const v = await body(req, appointmentCreate);
  const appointment = await bookAppointment(db, business.id, { leadId: v.lead_id, serviceId: v.service_id, start: v.start, end: v.end, notes: v.notes });
  after(dispatchQuietly);
  return ok({ appointment }, appointment.duplicate ? 200 : 201);
});
