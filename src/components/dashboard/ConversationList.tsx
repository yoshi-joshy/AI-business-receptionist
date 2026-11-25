import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { Avatar, Empty, Pager } from "@/components/ui";
import { ago } from "@/lib/utils/time";
import type { listConversations } from "@/services/chat";

type Data = Awaited<ReturnType<typeof listConversations>>;

export function ConversationList({ data, page, timezone, selected }: { data: Data; page: number; timezone: string; selected?: string }) {
  if (!data.conversations.length) return <Empty icon={MessagesSquare} title="No conversations yet">Chats with your customers will appear here.</Empty>;
  return (
    <>
      <ul className="divide-y divide-line">
        {data.conversations.map((c) => {
          const name = c.leads?.customer_name ?? "Visitor";
          const m = c.messages[0];
          return (
            <li key={c.id}>
              <Link href={`/dashboard/conversations/${c.id}?page=${page}`} aria-current={selected === c.id ? "page" : undefined} className={`flex gap-3 px-4 py-3.5 text-sm ${selected === c.id ? "bg-brand-soft" : "hover:bg-sunken"}`}>
                <Avatar name={name} />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2"><span className="truncate font-medium">{name}</span><span className="text-xs whitespace-nowrap text-ink-3">{ago(c.updated_at, timezone)}</span></span>
                  <span className="mt-0.5 block truncate text-ink-3">{m ? `${m.role === "assistant" ? "Receptionist: " : ""}${m.content}` : "No messages"}</span>
                  {c.lead_id && <span className="mt-1 block text-xs font-medium text-brand">Enquiry submitted</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Pager page={page} total={data.total} size={25} href={(p) => `/dashboard/conversations?page=${p}`} />
    </>
  );
}
export const pageNumber = (v: string | undefined) => Math.min(10_000, Math.max(1, Number.parseInt(v ?? "1", 10) || 1));
