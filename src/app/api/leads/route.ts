import { ok, query, route } from "@/lib/api";
import { apiSession } from "@/lib/supabase/session";
import { leadQuery } from "@/lib/validation";
import { listLeads, PAGE_SIZE } from "@/services/leads";

export const GET = route(async (req) => {
  const { db, business } = await apiSession();
  const q = query(req, leadQuery);
  return ok({ ...(await listLeads(db, business.id, q)), page: q.page, pageSize: PAGE_SIZE });
});
