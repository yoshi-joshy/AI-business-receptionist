import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { userClient } from "@/lib/supabase/server";

const NEXT = { email: "/dashboard", signup: "/dashboard", invite: "/set-password", recovery: "/set-password" } as const;

/** Target of the links in Supabase Auth emails. The destination is fixed per type, so there is no open redirect. */
export async function GET(req: NextRequest) {
  const tokenHash = req.nextUrl.searchParams.get("token_hash");
  const type = req.nextUrl.searchParams.get("type") as keyof typeof NEXT | null;
  if (tokenHash && type && Object.hasOwn(NEXT, type)) {
    const db = await userClient();
    const { error } = await db.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect(NEXT[type]);
  }
  redirect("/login?error=link");
}
