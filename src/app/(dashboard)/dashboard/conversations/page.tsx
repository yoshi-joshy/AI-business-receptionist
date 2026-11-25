import { MessagesSquare } from "lucide-react";
import type { Metadata } from "next";
import { ConversationList, pageNumber } from "@/components/dashboard/ConversationList";
import { Empty, PageHeader } from "@/components/ui";
import { pageSession } from "@/lib/supabase/session";
import { listConversations } from "@/services/chat";

export const metadata: Metadata = { title: "Conversations" };

export default async function Conversations({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = pageNumber((await searchParams).page);
  const { db, business } = await pageSession();
  const data = await listConversations(db, business.id, page);
  return (
    <>
      <PageHeader title="Conversations" description={`${data.total} in total`} />
      <div className="card grid overflow-hidden lg:h-[calc(100dvh-11rem)] lg:grid-cols-[20rem_1fr]">
        <div className="overflow-y-auto border-line lg:border-r"><ConversationList data={data} page={page} timezone={business.timezone} /></div>
        <div className="hidden place-content-center lg:grid"><Empty icon={MessagesSquare} title="Select a conversation" /></div>
      </div>
    </>
  );
}
