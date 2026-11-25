import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/AuthForm";
import { userClient } from "@/lib/supabase/server";
import { setPassword } from "../actions";

export const metadata: Metadata = { title: "Set password" };

export default async function SetPassword() {
  const { data } = await (await userClient()).auth.getUser();
  if (!data.user) redirect("/login?error=link");
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Choose a password</h1>
      <p className="mt-1 text-sm text-ink-2">{data.user.email}</p>
      <AuthForm action={setPassword} submit="Save password"
        fields={[{ name: "password", label: "New password", type: "password", autoComplete: "new-password", hint: "At least 10 characters", minLength: 10 }, { name: "confirm", label: "Confirm password", type: "password", autoComplete: "new-password" }]} />
    </>
  );
}
