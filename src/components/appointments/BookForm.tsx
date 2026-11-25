"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Notice } from "@/components/ui";
import { useToast } from "@/components/ui/Feedback";
import { api, messageOf } from "@/lib/client-api";

interface Slot { start: string; end: string; label: string }
interface Props { leadId: string; serviceId: string | null; services: { id: string; name: string }[] }

export function BookForm({ leadId, serviceId, services }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [service, setService] = useState(services.some((s) => s.id === serviceId) ? serviceId! : (services[0]?.id ?? ""));
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!services.length) return <p className="text-sm text-ink-3">Add an active service to book appointments.</p>;
  if (!open) return <button className="btn btn-secondary" onClick={() => setOpen(true)}>Book an appointment</button>;

  async function load(sid: string, d: string) {
    setService(sid);
    setDate(d);
    setSlots(null);
    setError(null);
    if (!d) return;
    setBusy(true);
    try {
      setSlots((await api<{ slots: Slot[] }>(`/api/appointments/availability?${new URLSearchParams({ date: d, service_id: sid })}`)).slots);
    } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  async function book(s: Slot) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/appointments", "POST", { lead_id: leadId, service_id: service, start: s.start, end: s.end });
      setOpen(false);
      setSlots(null);
      setDate("");
      toast("Appointment booked.");
      router.refresh();
    } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3 rounded-md bg-canvas p-4">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Service"><select className="field" value={service} onChange={(e) => load(e.target.value, date)}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Date"><input type="date" className="field" value={date} onChange={(e) => load(service, e.target.value)} /></Field>
      </div>
      {slots && (slots.length ? (
        <div className="flex flex-wrap gap-2">
          {slots.map((s) => <button key={s.start} disabled={busy} className="btn btn-sm btn-secondary" onClick={() => book(s)}>{s.label.split(" at ")[1]?.replace(/ \(.*/, "")}</button>)}
        </div>
      ) : <p className="text-sm text-ink-3">No times available on this date.</p>)}
      {busy && <p role="status" className="text-sm text-ink-3">Checking</p>}
      <button className="btn btn-sm btn-ghost" onClick={() => setOpen(false)}>Close</button>
    </div>
  );
}
