import { body, ok, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { settingsInput } from "@/lib/validation";
import { updateSettings } from "@/services/business";

export const GET = route(async () => ok({ business: (await apiSession()).business }));

export const PATCH = route(async (req) => {
  const { db, business } = await apiSession({ owner: true });
  return ok({ business: await updateSettings(db, business.id, await body(req, settingsInput)) });
});
