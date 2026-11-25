"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Field, Notice } from "@/components/ui";
import { api, messageOf } from "@/lib/client-api";
import { onboardingInput } from "@/lib/validation";

type Values = z.infer<typeof onboardingInput>;

export function OnboardingForm({ timezones }: { timezones: string[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(onboardingInput), defaultValues: { business_name: "", full_name: "", timezone: "UTC" },
  });
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezones.includes(tz)) setValue("timezone", tz);
  }, [setValue, timezones]);

  return (
    <form method="post" className="mt-5 space-y-4" onSubmit={handleSubmit(async (v) => {
      setError(null);
      try {
        await api("/api/onboarding", "POST", v);
        router.replace("/dashboard/services");
      } catch (e) { setError(messageOf(e)); }
    })}>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Business name" error={errors.business_name?.message}><input className="field" {...register("business_name")} /></Field>
      <Field label="Your name" error={errors.full_name?.message}><input className="field" autoComplete="name" {...register("full_name")} /></Field>
      <Field label="Timezone" error={errors.timezone?.message} hint="Opening hours and appointments use this timezone">
        <select className="field" {...register("timezone")}>{["UTC", ...timezones.filter((t) => t !== "UTC")].map((t) => <option key={t}>{t}</option>)}</select>
      </Field>
      <button className="btn btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? "Creating" : "Continue"}</button>
    </form>
  );
}
