import { after, type NextRequest, type NextResponse } from "next/server";
import { body, fail, ok, route } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { adminClient } from "@/lib/supabase/admin";
import { chatPost } from "@/lib/validation";
import { publicBusiness } from "@/services/business";
import { CHAT_COOKIE, closeConversation, handleMessage, isSessionToken, newSessionToken, transcript } from "@/services/chat";
import { dispatchQuietly } from "@/services/events";

export const maxDuration = 150;

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/api/chat",
  maxAge: 60 * 60 * 24 * 30,
};
const tokenFrom = (req: NextRequest) => {
  const t = req.cookies.get(CHAT_COOKIE)?.value;
  return isSessionToken(t) ? t : null;
};
async function businessFor(slug?: string | null) {
  const business = await publicBusiness(slug ?? undefined);
  if (!business) throw notFound("Business");
  return business;
}

export const GET = route(async (req) => {
  await rateLimit("chat-read", clientIp(req), 60, 60);
  const business = await businessFor(req.nextUrl.searchParams.get("business"));
  const token = tokenFrom(req);
  return ok({ messages: token ? await transcript(adminClient(), business.id, token) : [] });
});

export const POST = route(async (req) => {
  const ip = clientIp(req);
  await rateLimit("chat-minute", ip, 12, 60);
  await rateLimit("chat-day", ip, 200, 86_400);
  const input = await body(req, chatPost);
  const business = await businessFor(input.business);
  await rateLimit("chat-business-day", business.id, 3000, 86_400);

  const token = tokenFrom(req) ?? newSessionToken();
  // Notifications go out after the reply; failures stay queued and never affect the customer.
  after(dispatchQuietly);
  let res: NextResponse;
  try {
    res = ok({ messages: await handleMessage(adminClient(), business, token, input) });
  } catch (e) {
    // Keep the session even when the reply fails, so a retry continues this conversation.
    res = fail(e, { path: "/api/chat" });
  }
  res.cookies.set(CHAT_COOKIE, token, cookieOptions);
  return res;
});

/** Ends the conversation so the next message starts a fresh one. */
export const DELETE = route(async (req) => {
  await rateLimit("chat-read", clientIp(req), 60, 60);
  const business = await businessFor(req.nextUrl.searchParams.get("business"));
  const token = tokenFrom(req);
  if (token) await closeConversation(adminClient(), business.id, token);
  const res = ok({ closed: true });
  res.cookies.set(CHAT_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return res;
});
