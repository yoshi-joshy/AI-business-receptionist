import { body, ok, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { serviceInput } from "@/lib/validation";
import { createService, listServices } from "@/services/business";

export const GET = route(async () => {
  const { db, business } = await apiSession();
  return ok({ services: await listServices(db, business.id) });
});

export const POST = route(async (req) => {
  const { db, business } = await apiSession({ owner: true });
  return ok({ service: await createService(db, business.id, await body(req, serviceInput)) }, 201);
});
