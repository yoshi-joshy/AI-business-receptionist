import { ok, requireSecret, route } from "@/lib/api";
import { env } from "@/lib/env";
import { dispatchOutbox } from "@/services/events";

export const maxDuration = 60;

/** For any scheduler that can send `Authorization: Bearer <CRON_SECRET>` (Vercel Cron does). */
export const GET = route(
  async (req) => {
    await requireSecret(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? null, env().CRON_SECRET);
    return ok(await dispatchOutbox());
  },
  { skipOriginCheck: true },
);
