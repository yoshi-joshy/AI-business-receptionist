"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Clock, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Empty, Field, Notice, PageHeader } from "@/components/ui";
import { ConfirmDialog, useToast } from "@/components/ui/Feedback";
import { api, messageOf } from "@/lib/client-api";
import { durationLabel, priceLabel } from "@/lib/utils/format";
import { serviceInput, type ServiceInput } from "@/lib/validation";
import type { Service } from "@/types";

export function ServiceManager({ services, canEdit }: { services: Service[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Service | "new" | null>(null);
  const [deleting, setDeleting] = useState<Service | null>(null);
  const toast = useToast();

  async function act(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      toast(done);
      router.refresh();
    } catch (e) { toast(messageOf(e), "error"); }
  }
  return (
    <>
      <PageHeader title="Services" description={canEdit ? "The receptionist only offers active services, at the prices listed here." : "Only the owner can change services."}>
        {canEdit && <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} aria-hidden /> Add service</button>}
      </PageHeader>
      <div className="card overflow-hidden">
        {services.length ? (
          <ul className="divide-y divide-line">
            {services.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
                <div className={`min-w-0 flex-1 basis-64 ${s.active ? "" : "opacity-60"}`}>
                  <p className="font-medium">{s.name}</p>
                  {s.description && <p className="mt-0.5 text-sm text-ink-2">{s.description}</p>}
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-4 text-sm"><span className="font-medium">{priceLabel(s.price_from, s.price_to)}</span><span className="inline-flex items-center gap-1.5 text-ink-3"><Clock size={14} aria-hidden /> {durationLabel(s.estimated_duration)}</span></p>
                </div>
                {canEdit ? (
                  <div className="flex items-center gap-1">
                    <button role="switch" aria-checked={s.active} aria-label={`${s.name} visible to customers`} onClick={() => act(() => api(`/api/services/${s.id}`, "PATCH", { active: !s.active }), s.active ? `${s.name} is now hidden.` : `${s.name} is now visible.`)} className="mr-2 flex items-center gap-2 text-sm text-ink-2">
                      <span aria-hidden className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${s.active ? "bg-brand" : "bg-line-strong"}`}><span className={`size-4 rounded-full bg-white transition-transform ${s.active ? "translate-x-4" : ""}`} /></span>
                      <span className="w-12 text-left">{s.active ? "Visible" : "Hidden"}</span>
                    </button>
                    <button aria-label={`Edit ${s.name}`} title="Edit" className="btn btn-ghost btn-icon" onClick={() => setEditing(s)}><Pencil size={15} aria-hidden /></button>
                    <button aria-label={`Delete ${s.name}`} title="Delete" className="btn btn-ghost btn-icon" onClick={() => setDeleting(s)}><Trash2 size={15} aria-hidden /></button>
                  </div>
                ) : <span className="text-sm text-ink-3">{s.active ? "Visible" : "Hidden"}</span>}
              </li>
            ))}
          </ul>
        ) : <Empty icon={Wrench} title="No services yet" action={canEdit ? <button className="btn btn-primary" onClick={() => setEditing("new")}>Add your first service</button> : undefined}>Add the services you offer so the receptionist can answer questions and book appointments.</Empty>}
      </div>
      {editing && <ServiceDialog service={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast("Service saved."); router.refresh(); }} />}
      {deleting && <ConfirmDialog danger title={`Delete ${deleting.name}?`} body="Customers will no longer see it. Past enquiries are kept. This cannot be undone." confirm="Delete service" onConfirm={() => act(() => api(`/api/services/${deleting.id}`, "DELETE"), "Service deleted.")} onClose={() => setDeleting(null)} />}
    </>
  );
}

const numeric = { setValueAs: (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v)) };

function ServiceDialog({ service, onClose, onSaved }: { service: Service | null; onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ServiceInput>({
    resolver: zodResolver(serviceInput),
    defaultValues: {
      name: service?.name ?? "", description: service?.description ?? "", price_from: service?.price_from ?? null,
      price_to: service?.price_to ?? null, estimated_duration: service?.estimated_duration ?? 60, active: service?.active ?? true,
    },
  });
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={service ? "Edit service" : "Add service"} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-[10px] p-0 shadow-float">
      <form method="post" className="space-y-4 p-6" onSubmit={handleSubmit(async (v) => {
        setError(null);
        try {
          await api(service ? `/api/services/${service.id}` : "/api/services", service ? "PATCH" : "POST", v);
          onSaved();
        } catch (e) { setError(messageOf(e)); }
      })}>
        <h2 className="text-lg font-semibold tracking-tight">{service ? "Edit service" : "Add service"}</h2>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Name" error={errors.name?.message}><input className="field" aria-invalid={!!errors.name} {...register("name")} /></Field>
        <Field label="Description" error={errors.description?.message}><textarea className="field" rows={3} {...register("description")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Minimum price" error={errors.price_from?.message}><input className="field" type="number" min="0" step="0.01" {...register("price_from", numeric)} /></Field>
          <Field label="Maximum price" error={errors.price_to?.message}><input className="field" type="number" min="0" step="0.01" {...register("price_to", numeric)} /></Field>
        </div>
        <Field label="Estimated duration (minutes)" error={errors.estimated_duration?.message}><input className="field" type="number" min="15" max="720" {...register("estimated_duration", { valueAsNumber: true })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register("active")} /> Visible to customers</label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()}>Cancel</button>
          <button className="btn btn-primary" disabled={isSubmitting}>Save</button>
        </div>
      </form>
    </dialog>
  );
}
