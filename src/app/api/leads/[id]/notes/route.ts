import { body, idParam, ok, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { noteInput } from "@/lib/validation";
import { addNote } from "@/services/leads";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { db, business, profile } = await apiSession();
  const { content } = await body(req, noteInput);
  return ok({ note: await addNote(db, business.id, await idParam(ctx), profile.id, content) }, 201);
});
