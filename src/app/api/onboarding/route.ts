import { body, ok, route } from "@/lib/api";
import { unauthorized } from "@/lib/errors";
import { userClient } from "@/lib/supabase/server";
import { onboardingInput } from "@/lib/validation";
import { createBusinessForUser } from "@/services/business";

/** The database function checks the session, email confirmation and that the user has no business yet. */
export const POST = route(async (req) => {
  const db = await userClient();
  const { data } = await db.auth.getUser();
  if (!data.user) throw unauthorized();
  return ok(await createBusinessForUser(db, await body(req, onboardingInput)), 201);
});
