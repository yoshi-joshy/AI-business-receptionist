"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Field, Notice } from "@/components/ui";
import { api, messageOf } from "@/lib/client-api";
import { inviteInput } from "@/lib/validation";

type Values = z.infer<typeof inviteInput>;

export function InviteForm() {
  const router = useRouter();
  const [result, setResult] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(inviteInput), defaultValues: { email: "", full_name: "" } });
  return (
    <form method="post" className="mt-4 space-y-3 border-t border-line pt-4" onSubmit={handleSubmit(async (v) => {
      setResult(null);
      try {
        await api("/api/team", "POST", v);
        setResult({ tone: "success", text: `Invitation sent to ${v.email}.` });
        reset();
        router.refresh();
      } catch (e) { setResult({ tone: "error", text: messageOf(e) }); }
    })}>
      <h3 className="text-sm font-medium">Invite staff</h3>
      <p className="text-sm text-ink-3">Staff can manage leads and appointments, but not services, settings or the team.</p>
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" error={errors.full_name?.message}><input className="field" {...register("full_name")} /></Field>
        <Field label="Email" error={errors.email?.message}><input className="field" type="email" {...register("email")} /></Field>
      </div>
      <button className="btn btn-secondary" disabled={isSubmitting}>Send invitation</button>
    </form>
  );
}
