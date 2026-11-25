import { body, ok, route } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { apiSession } from "@/lib/supabase/session";
import { inviteInput } from "@/lib/validation";
import { inviteStaff, listTeam } from "@/services/business";

export const GET = route(async () => {
  const { db, business } = await apiSession();
  return ok({ team: await listTeam(db, business.id) });
});

export const POST = route(async (req) => {
  const { business } = await apiSession({ owner: true });
  await rateLimit("invite", business.id, 20, 86_400);
  return ok(await inviteStaff(business.id, await body(req, inviteInput)), 201);
});
