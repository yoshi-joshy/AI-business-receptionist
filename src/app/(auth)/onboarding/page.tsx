import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/OnboardingForm";
import { userClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Set up your business" };

export default async function Onboarding() {
  const db = await userClient();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await db.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
  if (profile) redirect("/dashboard");
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Set up your business</h1>
      <p className="mt-1 text-sm text-ink-2">You can add services and opening hours next.</p>
      <OnboardingForm timezones={Intl.supportedValuesOf("timeZone")} />
    </>
  );
}
