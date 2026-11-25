"use client";

import { Mail, MapPin, Phone, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar, Badge } from "@/components/ui";
import { ConfirmDialog, useToast } from "@/components/ui/Feedback";
import { api, messageOf } from "@/lib/client-api";
import { telHref } from "@/lib/utils/format";
import { formatTime, inZone } from "@/lib/utils/time";
import type { AppointmentDetail } from "@/services/appointments";

export function AppointmentDrawer({ a, timezone, back }: { a: AppointmentDetail; timezone: string; back: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const toast = useToast();
  const [notes, setNotes] = useState(a.notes);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);

  async function patch(json: object, done: string) {
    setBusy(true);
    try {
      await api(`/api/appointments/${a.id}`, "PATCH", json);
      toast(done);
      router.refresh();
    } catch (e) { toast(messageOf(e), "error"); } finally { setBusy(false); }
  }
  const close = () => router.replace(back, { scroll: false });
  const lead = a.leads;
  const live = a.status === "requested" || a.status === "confirmed";
  return (
    <>
      <dialog ref={ref} onClose={close} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }} aria-label="Appointment details" className="m-0 ml-auto h-dvh max-h-none w-full max-w-md bg-panel p-0 shadow-float">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3"><Badge value={a.status} /><button aria-label="Close" className="btn btn-ghost btn-icon" onClick={() => ref.current?.close()}><X size={17} aria-hidden /></button></div>
          <div className="flex-1 space-y-6 overflow-y-auto p-5 text-sm">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">{a.services?.name}</h2>
              <p className="mt-1 text-[15px]">{inZone(a.scheduled_start, timezone).toFormat("cccc d LLLL yyyy")}</p>
              <p className="text-ink-2">{formatTime(a.scheduled_start, timezone)} to {formatTime(a.scheduled_end, timezone)} <span className="text-ink-3">({timezone})</span></p>
            </div>
            <div className="rounded-md border border-line p-4">
              <div className="flex items-center gap-3"><Avatar name={lead?.customer_name ?? ""} /><span className="flex-1 font-medium">{lead?.customer_name}</span><Link href={`/dashboard/leads/${a.lead_id}`} className="font-medium text-brand hover:underline">View lead</Link></div>
              <ul className="mt-3 space-y-2 text-ink-2">
                {lead && <li className="flex gap-2.5"><Phone size={15} aria-hidden className="mt-0.5 shrink-0" /><a className="hover:underline" href={telHref(lead.phone)}>{lead.phone}</a></li>}
                {lead && <li className="flex gap-2.5"><Mail size={15} aria-hidden className="mt-0.5 shrink-0" /><a className="break-all hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a></li>}
                <li className="flex gap-2.5"><MapPin size={15} aria-hidden className="mt-0.5 shrink-0" />{lead?.address ?? "No address provided"}</li>
              </ul>
            </div>
            <label className="block"><span className="mb-1.5 block font-medium">Notes</span><textarea className="field" rows={4} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Access details, parts needed" /></label>
            {notes !== a.notes && <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => patch({ notes }, "Notes saved.")}>Save notes</button>}
          </div>
          {live && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-line p-4">
              <button className="btn btn-danger-quiet" disabled={busy} onClick={() => setAsking(true)}>Cancel appointment</button>
              {a.status === "requested" ? <button className="btn btn-primary" disabled={busy} onClick={() => patch({ status: "confirmed" }, "Appointment confirmed.")}>Confirm</button> : <button className="btn btn-primary" disabled={busy} onClick={() => patch({ status: "completed" }, "Marked as completed.")}>Mark completed</button>}
            </div>
          )}
        </div>
      </dialog>
      {asking && <ConfirmDialog danger title="Cancel this appointment?" body={`The time becomes available again and ${lead?.customer_name ?? "the customer"} is notified if email is set up. This cannot be undone.`} confirm="Cancel appointment" onConfirm={() => patch({ status: "cancelled" }, "Appointment cancelled.")} onClose={() => setAsking(false)} />}
    </>
  );
}
