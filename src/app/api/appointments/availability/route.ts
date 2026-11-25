import { ok, query, route } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { apiSession } from "@/lib/supabase/session";
import { availabilityQuery } from "@/lib/validation";
import { slotsOn } from "@/services/availability";
import { listActiveServices } from "@/services/business";

export const GET = route(async (req) => {
  const { db, business } = await apiSession();
  const q = query(req, availabilityQuery);
  const service = (await listActiveServices(db, business.id)).find((s) => s.id === q.service_id);
  if (!service) throw new AppError("service_not_found", 422, "That service is not available.");
  return ok({ timezone: business.timezone, slots: await slotsOn(db, business, q.date, service.estimated_duration) });
});
