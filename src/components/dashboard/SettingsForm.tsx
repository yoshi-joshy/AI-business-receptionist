"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, useWatch, type Control, type UseFormRegister } from "react-hook-form";
import { Field } from "@/components/ui";
import { useToast } from "@/components/ui/Feedback";
import { api, messageOf } from "@/lib/client-api";
import { DAYS, settingsInput, type BusinessHours, type SettingsInput } from "@/lib/validation";
import type { Business } from "@/types";

const DAY_LABEL = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const orNull = { setValueAs: (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v) };

export function SettingsForm({ business: b, canEdit, timezones }: { business: Business; canEdit: boolean; timezones: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const hours = b.business_hours as Partial<BusinessHours>;
  const { register, control, handleSubmit, setValue, reset, formState: { errors, isSubmitting, isDirty } } = useForm<SettingsInput>({
    resolver: zodResolver(settingsInput),
    defaultValues: {
      name: b.name, description: b.description, email: b.email, phone: b.phone, timezone: b.timezone, address: b.address,
      business_hours: Object.fromEntries(DAYS.map((d) => [d, hours[d] ?? []])) as BusinessHours,
      booking_mode: b.booking_mode as "request" | "instant", slot_interval_minutes: b.slot_interval_minutes, buffer_minutes: b.buffer_minutes,
      min_notice_minutes: b.min_notice_minutes, max_advance_days: b.max_advance_days, closed_dates: b.closed_dates,
    },
  });
  const closed = useWatch({ control, name: "closed_dates" });
  const [newDate, setNewDate] = useState("");
  const num = (name: "slot_interval_minutes" | "buffer_minutes" | "min_notice_minutes" | "max_advance_days", label: string, hint: string) => (
    <Field label={label} hint={hint} error={errors[name]?.message}><input type="number" className="field" {...register(name, { valueAsNumber: true })} /></Field>
  );
  return (
    <form method="post" onSubmit={handleSubmit(
      async (v) => {
        try {
          await api("/api/settings", "PATCH", v);
          reset(v);
          toast("Settings saved.");
          router.refresh();
        } catch (e) { toast(messageOf(e), "error"); }
      },
      () => toast("Please fix the highlighted fields.", "error"),
    )}>
      <fieldset disabled={!canEdit} className="min-w-0 space-y-4">
        <section id="details" className="card space-y-4 p-5">
          <h2 className="font-semibold tracking-tight">Business details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" error={errors.name?.message}><input className="field" {...register("name")} /></Field>
            <Field label="Timezone" error={errors.timezone?.message}>
              <select className="field" {...register("timezone")}>{[...new Set([b.timezone, "UTC", ...timezones])].map((t) => <option key={t}>{t}</option>)}</select>
            </Field>
            <Field label="Email" hint="Receives new enquiry notifications" error={errors.email?.message}><input className="field" type="email" {...register("email", orNull)} /></Field>
            <Field label="Phone" error={errors.phone?.message}><input className="field" {...register("phone", orNull)} /></Field>
          </div>
          <Field label="Address" error={errors.address?.message}><input className="field" {...register("address", orNull)} /></Field>
          <Field label="Description" hint="The receptionist uses this to describe your business" error={errors.description?.message}><textarea rows={3} className="field" {...register("description")} /></Field>
        </section>
        <section id="hours" className="card p-5">
          <h2 className="font-semibold tracking-tight">Opening hours</h2>
          <div className="mt-3 divide-y divide-line">
            {DAYS.map((d) => <Day key={d} day={d} control={control} register={register} error={errors.business_hours?.[d]} />)}
          </div>
          <h3 className="mt-5 text-sm font-medium">Closed dates</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {[...closed].sort().map((d) => (
              <span key={d} className="inline-flex items-center gap-1 rounded border border-line px-2 py-1 text-sm">{d}
                <button type="button" aria-label={`Remove ${d}`} onClick={() => setValue("closed_dates", closed.filter((x) => x !== d), { shouldDirty: true })}><X size={13} aria-hidden /></button>
              </span>
            ))}
            <input type="date" aria-label="Closed date" className="field w-auto" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
            <button type="button" className="btn btn-secondary" disabled={!newDate || closed.includes(newDate)} onClick={() => { setValue("closed_dates", [...closed, newDate], { shouldDirty: true }); setNewDate(""); }}>Add date</button>
          </div>
        </section>
        <section id="booking" className="card space-y-4 p-5">
          <h2 className="font-semibold tracking-tight">Booking rules</h2>
          <Field label="When a customer books" error={errors.booking_mode?.message}>
            <select className="field" {...register("booking_mode")}>
              <option value="request">Hold the time until we confirm it</option>
              <option value="instant">Confirm automatically</option>
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {num("slot_interval_minutes", "Start times every (minutes)", "5 to 240")}
            {num("buffer_minutes", "Gap between appointments (minutes)", "0 to 240")}
            {num("min_notice_minutes", "Minimum notice (minutes)", "How far ahead customers must book")}
            {num("max_advance_days", "Booking window (days)", "How far into the future customers can book")}
          </div>
        </section>
        {canEdit && isDirty && (
          <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-[10px] bg-ink py-2.5 pr-2.5 pl-4 text-sm text-white shadow-float">
            <span>You have unsaved changes</span>
            <span className="flex gap-2"><button type="button" className="h-9 rounded-md px-3 font-medium hover:bg-white/10" onClick={() => reset()}>Discard</button><button className="h-9 rounded-md bg-white px-3 font-medium text-ink disabled:opacity-60" disabled={isSubmitting}>{isSubmitting ? "Saving" : "Save settings"}</button></span>
          </div>
        )}
      </fieldset>
    </form>
  );
}

interface DayProps {
  day: (typeof DAYS)[number];
  control: Control<SettingsInput>;
  register: UseFormRegister<SettingsInput>;
  error?: unknown;
}
function Day({ day, control, register, error }: DayProps) {
  const { fields, append, remove } = useFieldArray({ control, name: `business_hours.${day}` });
  return (
    <div className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
      <span className="w-24 flex-1 pt-2 sm:flex-none">{DAY_LABEL[day]}</span>
      <div className="order-last min-w-0 basis-full space-y-2 sm:order-none sm:flex-1 sm:basis-0">
        {fields.map((f, i) => (
          <div key={f.id} className="flex items-center gap-2">
            <input type="time" aria-label={`${DAY_LABEL[day]} opens`} className="field w-auto min-w-0 flex-1 px-2 sm:flex-none sm:px-3" {...register(`business_hours.${day}.${i}.open`)} />
            <span className="text-ink-3">to</span>
            <input type="time" aria-label={`${DAY_LABEL[day]} closes`} className="field w-auto min-w-0 flex-1 px-2 sm:flex-none sm:px-3" {...register(`business_hours.${day}.${i}.close`)} />
            <button type="button" className="btn btn-secondary w-9 px-0" aria-label="Remove hours" onClick={() => remove(i)}><X size={14} aria-hidden /></button>
          </div>
        ))}
        {!fields.length && <p className="pt-2 text-ink-3">Closed</p>}
        {Boolean(error) && <p role="alert" className="text-xs text-red-700">Closing time must be after opening time</p>}
      </div>
      <button type="button" className="btn btn-secondary" disabled={fields.length >= 4} onClick={() => append({ open: "09:00", close: "17:00" })}><Plus size={14} aria-hidden /> Add hours</button>
    </div>
  );
}
