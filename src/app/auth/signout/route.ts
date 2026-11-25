import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { env } from "@/lib/env";
import { userClient } from "@/lib/supabase/server";

export const POST = route(async () => {
  const db = await userClient();
  await db.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/login", env().NEXT_PUBLIC_APP_URL), 303);
});
