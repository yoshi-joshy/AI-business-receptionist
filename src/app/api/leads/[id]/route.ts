import { body, idParam, ok, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { leadPatch } from "@/lib/validation";
import { getLead, updateLeadStatus } from "@/services/leads";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const { db, business } = await apiSession();
  return ok(await getLead(db, business.id, await idParam(ctx)));
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { db, business } = await apiSession();
  const { status } = await body(req, leadPatch);
  return ok({ lead: await updateLeadStatus(db, business.id, await idParam(ctx), status) });
});
