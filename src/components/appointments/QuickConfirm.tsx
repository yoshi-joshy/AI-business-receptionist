"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/ui/Feedback";
import { api, messageOf } from "@/lib/client-api";

export function QuickConfirm({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn btn-sm btn-primary" disabled={busy} aria-label={`Confirm appointment for ${name}`} onClick={async () => {
      setBusy(true);
      try {
        await api(`/api/appointments/${id}`, "PATCH", { status: "confirmed" });
        toast(`Appointment confirmed for ${name}.`);
        router.refresh();
      } catch (e) {
        toast(messageOf(e), "error");
        setBusy(false);
      }
    }}>Confirm</button>
  );
}
