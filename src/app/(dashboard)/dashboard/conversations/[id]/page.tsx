import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConversationList, pageNumber } from "@/components/dashboard/ConversationList";
import { Transcript } from "@/components/dashboard/Transcript";
import { PageHeader } from "@/components/ui";
import { fromDb } from "@/lib/errors";
import { pageSession } from "@/lib/supabase/session";
import { formatDateTime } from "@/lib/utils/time";
import { uuid } from "@/lib/validation";
import { conversationMessages, listConversations } from "@/services/chat";

export const metadata: Metadata = { title: "Conversation" };

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> }) {
  const id = uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const page = pageNumber((await searchParams).page);
  const { db, business } = await pageSession();
  const { data: c, error } = await db.from("conversations").select("id, created_at").eq("id", id.data).eq("business_id", business.id).maybeSingle();
  if (error) throw fromDb(error);
  if (!c) notFound();
  const [data, messages, links] = await Promise.all([
    listConversations(db, business.id, page),
    conversationMessages(db, c.id),
    db.from("conversation_leads").select("lead_id, leads(customer_name)").eq("conversation_id", c.id),
  ]);
  return (
    <>
      <Link href="/dashboard/conversations" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink lg:hidden"><ChevronLeft size={15} aria-hidden /> Conversations</Link>
      <div className="hidden lg:block"><PageHeader title="Conversations" description={`${data.total} in total`} /></div>
      <div className="card grid overflow-hidden lg:h-[calc(100dvh-11rem)] lg:grid-cols-[20rem_1fr]">
        <div className="hidden overflow-y-auto border-r border-line lg:block"><ConversationList data={data} page={page} timezone={business.timezone} selected={c.id} /></div>
        <section className="flex min-h-0 flex-col">
          <div className="card-head">
            <div><h2 className="text-sm font-semibold">{links.data?.[0]?.leads?.customer_name ?? "Visitor"}</h2><p className="text-xs text-ink-3">Started {formatDateTime(c.created_at, business.timezone)}</p></div>
            <div className="flex flex-wrap gap-2">{links.data?.map((l, i) => <Link key={l.lead_id} href={`/dashboard/leads/${l.lead_id}`} className="btn btn-sm btn-secondary">View lead{links.data.length > 1 ? ` ${i + 1}` : ""}</Link>)}</div>
          </div>
          <div tabIndex={0} aria-label="Transcript" className="min-h-0 flex-1 overflow-y-auto p-5"><Transcript messages={messages} timezone={business.timezone} /></div>
        </section>
      </div>
    </>
  );
}
