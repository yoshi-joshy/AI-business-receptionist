import { AlertCircle, CheckCircle2 } from "lucide-react";
import { formatTime } from "@/lib/utils/time";
import type { Message } from "@/types";

const ACTION: Record<string, string> = { get_services: "Looked up services", create_lead: "Saved the enquiry", check_availability: "Checked availability", book_appointment: "Booked the appointment" };

export function Transcript({ messages, timezone }: { messages: Message[]; timezone: string }) {
  if (!messages.length) return <p className="text-sm text-ink-3">No messages.</p>;
  return (
    <ol className="space-y-3">
      {messages.map((m) => {
        if (m.role === "tool") {
          const r = m.tool_result as { ok?: boolean; message?: string } | null;
          const ok = r?.ok === true;
          const Icon = ok ? CheckCircle2 : AlertCircle;
          return <li key={m.id} className="flex items-center justify-center gap-1.5 text-center text-xs text-ink-3"><Icon size={13} aria-hidden className={ok ? "text-emerald-700" : "text-red-700"} />{ok ? ACTION[m.tool_name ?? ""] : `${ACTION[m.tool_name ?? ""]?.replace(/^\w/, (c) => c.toLowerCase()).replace(/^/, "Not completed: ")}. ${r?.message ?? ""}`}</li>;
        }
        const customer = m.role === "user";
        return (
          <li key={m.id} className={`flex flex-col ${customer ? "items-start" : "items-end"}`}>
            <div className={`max-w-[85%] rounded-lg px-3.5 py-2 text-sm break-words whitespace-pre-wrap ${customer ? "rounded-bl-sm bg-sunken" : "rounded-br-sm bg-brand-soft"}`}>{m.content}</div>
            <span className="mt-1 px-1 text-xs text-ink-3">{customer ? "Customer" : "Receptionist"}, {formatTime(m.created_at, timezone)}</span>
          </li>
        );
      })}
    </ol>
  );
}
