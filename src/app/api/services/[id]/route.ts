import { body, idParam, ok, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { servicePatch } from "@/lib/validation";
import { deleteService, updateService } from "@/services/business";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { db, business } = await apiSession({ owner: true });
  return ok({ service: await updateService(db, business.id, await idParam(ctx), await body(req, servicePatch)) });
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { db, business } = await apiSession({ owner: true });
  await deleteService(db, business.id, await idParam(ctx));
  return ok({ deleted: true });
});
