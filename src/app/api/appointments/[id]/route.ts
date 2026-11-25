import { after } from "next/server";
import { body, idParam, ok, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { appointmentPatch } from "@/lib/validation";
import { getAppointment, setAppointmentNotes, setAppointmentStatus } from "@/services/appointments";
import { dispatchQuietly } from "@/services/events";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const { db, business } = await apiSession();
  return ok({ appointment: await getAppointment(db, business.id, await idParam(ctx)) });
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { db, business } = await apiSession();
  const id = await idParam(ctx);
  const v = await body(req, appointmentPatch);
  if (v.notes !== undefined) await setAppointmentNotes(db, business.id, id, v.notes);
  if (v.status) {
    await setAppointmentStatus(db, id, v.status);
    after(dispatchQuietly);
  }
  return ok({ appointment: await getAppointment(db, business.id, id) });
});
