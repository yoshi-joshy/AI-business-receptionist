"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/ui/Feedback";
import { api, messageOf } from "@/lib/client-api";
import { titleCase } from "@/lib/utils/format";
import type { LeadStatus } from "@/types";

const STAGES: LeadStatus[] = ["new", "contacted", "qualified", "quoted", "converted"];

export function Pipeline({ id, status }: { id: string; status: LeadStatus }) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(status);
  const [busy, setBusy] = useState(false);
  async function change(next: LeadStatus) {
    if (next === value || busy) return;
    const before = value;
    setValue(next);
    setBusy(true);
    try {
      await api(`/api/leads/${id}`, "PATCH", { status: next });
      toast(`Marked as ${next}.`);
      router.refresh();
    } catch (e) {
      setValue(before);
      toast(messageOf(e), "error");
    } finally { setBusy(false); }
  }
  const at = STAGES.indexOf(value);
  return (
    <div role="group" aria-label="Lead status" className="card mb-4 grid grid-cols-3 gap-1 p-2 sm:flex">
        {STAGES.map((s, i) => {
          const on = s === value;
          return (
            <button key={s} disabled={busy} aria-pressed={on} onClick={() => change(s)} className={`flex h-9 items-center justify-center sm:flex-1 gap-1.5 rounded-md px-2 text-sm whitespace-nowrap ${on ? "bg-brand font-medium text-white" : at > i ? "bg-brand-soft text-brand-dark" : "text-ink-2 hover:bg-sunken"}`}>
              {at > i && <Check size={14} aria-hidden />}{titleCase(s)}
            </button>
          );
        })}
      <button disabled={busy} aria-pressed={value === "lost"} onClick={() => change("lost")} className={`h-9 rounded-md px-3 text-sm ${value === "lost" ? "bg-ink font-medium text-white" : "text-ink-2 hover:bg-sunken"}`}>Lost</button>
    </div>
  );
}

export function NoteForm({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form method="post" className="space-y-2" onSubmit={async (e) => {
      e.preventDefault();
      if (!text.trim()) return;
      setBusy(true);
      try {
        await api(`/api/leads/${id}/notes`, "POST", { content: text });
        setText("");
        toast("Note added.");
        router.refresh();
      } catch (err) { toast(messageOf(err), "error"); } finally { setBusy(false); }
    }}>
      <textarea className="field" rows={2} maxLength={4000} aria-label="New note" placeholder="Add a note only your team can see" value={text} onChange={(e) => setText(e.target.value)} />
      {text.trim() && <button className="btn btn-sm btn-primary" disabled={busy}>Add note</button>}
    </form>
  );
}
