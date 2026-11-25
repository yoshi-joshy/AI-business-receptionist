"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/(auth)/actions";
import { Field, Notice } from "@/components/ui";

interface FieldDef {
  name: string;
  label: string;
  type: string;
  autoComplete: string;
  hint?: string;
  minLength?: number;
}
interface Props {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields: FieldDef[];
  submit: string;
  initialError?: string;
}

export function AuthForm({ action, fields, submit, initialError }: Props) {
  const [state, run, pending] = useActionState(action, { error: initialError });
  return (
    <form action={run} className="mt-5 space-y-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.message && <Notice tone="success">{state.message}</Notice>}
      {fields.map(({ label, hint, ...f }) => (
        <Field key={f.name} label={label} hint={hint}><input {...f} required className="field h-10" /></Field>
      ))}
      <button className="btn btn-primary h-10 w-full" disabled={pending}>{pending ? "Please wait" : submit}</button>
    </form>
  );
}
