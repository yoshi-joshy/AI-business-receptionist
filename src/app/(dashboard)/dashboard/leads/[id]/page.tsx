import { ChevronLeft, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookForm } from "@/components/appointments/BookForm";
import { Transcript } from "@/components/dashboard/Transcript";
import { NoteForm, Pipeline } from "@/components/leads/LeadActions";
import { Avatar, Badge, CardHead } from "@/components/ui";
import { AppError } from "@/lib/errors";
import { pageSession } from "@/lib/supabase/session";
import { sourceLabel, telHref, titleCase } from "@/lib/utils/format";
import { ago, formatDateTime } from "@/lib/utils/time";
import { uuid } from "@/lib/validation";
import { listActiveServices } from "@/services/business";
import { conversationMessages } from "@/services/chat";
import { getLead } from "@/services/leads";
import type { LeadStatus } from "@/types";

export const metadata: Metadata = { title: "Lead" };

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const id = uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const { db, business } = await pageSession();
  const { lead, notes, conversationIds, appointments } = await getLead(db, business.id, id.data).catch((e) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  const [services, messages] = await Promise.all([listActiveServices(db, business.id), conversationIds[0] ? conversationMessages(db, conversationIds[0]) : []]);
  const tz = business.timezone;
  const facts = Object.entries((lead.qualification_data ?? {}) as Record<string, unknown>);
  const details: [string, React.ReactNode][] = [
    ["Email", <a key="e" className="hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a>],
    ["Phone", <a key="p" className="hover:underline" href={telHref(lead.phone)}>{lead.phone}</a>],
    ["Address", lead.address ?? "Not provided"],
    ["Source", sourceLabel(lead.source)],
    ["Received", formatDateTime(lead.created_at, tz)],
  ];
  return (
    <>
      <Link href="/dashboard/leads" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ChevronLeft size={15} aria-hidden /> Leads</Link>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <Avatar name={lead.customer_name} large />
        <div className="min-w-0 flex-1 basis-52"><h1 className="truncate text-[22px] leading-7 font-semibold tracking-tight">{lead.customer_name}</h1><p className="text-sm text-ink-2">{lead.services?.name ?? "General enquiry"}, {ago(lead.created_at, tz)}</p></div>
        <div className="flex gap-2"><a className="btn btn-secondary" href={telHref(lead.phone)}><Phone size={15} aria-hidden /> Call</a><a className="btn btn-secondary" href={`mailto:${lead.email}`}><Mail size={15} aria-hidden /> Email</a></div>
      </div>
      <Pipeline id={lead.id} status={lead.status as LeadStatus} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <section className="card">
            <CardHead title="Requested work" />
            <div className="p-5">
              <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{lead.description}</p>
              {facts.length > 0 && <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-line pt-5 text-sm sm:grid-cols-3">{facts.map(([k, v]) => <div key={k}><dt className="text-ink-3">{titleCase(k)}</dt><dd className="mt-0.5 font-medium">{String(v)}</dd></div>)}</dl>}
            </div>
          </section>
          <section className="card">
            <CardHead title="Appointments" />
            <div className="p-5">
              {appointments.length > 0 && <ul className="mb-4 divide-y divide-line rounded-md border border-line">{appointments.map((a) => <li key={a.id}><Link href={`/dashboard/appointments?open=${a.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-sunken"><span><span className="font-medium">{formatDateTime(a.scheduled_start, tz)}</span> <span className="text-ink-3">{a.services?.name}</span></span><Badge value={a.status} /></Link></li>)}</ul>}
              <BookForm leadId={lead.id} serviceId={lead.service_id} services={services.map((s) => ({ id: s.id, name: s.name }))} />
            </div>
          </section>
          {messages.length > 0 && (
            <section className="card"><CardHead title="Conversation" href={`/dashboard/conversations/${conversationIds[0]}`} link="Open" /><div className="max-h-112 overflow-y-auto p-5" tabIndex={0} aria-label="Conversation transcript"><Transcript messages={messages} timezone={tz} /></div>
              {conversationIds.length > 1 && <p className="border-t border-line px-5 py-3 text-sm">{conversationIds.slice(1).map((c, i) => <Link key={c} className="mr-4 text-brand hover:underline" href={`/dashboard/conversations/${c}`}>Conversation {i + 2}</Link>)}</p>}
            </section>
          )}
        </div>
        <aside className="space-y-4">
          <section className="card"><CardHead title="Customer" /><dl className="space-y-3.5 p-5 text-sm">{details.map(([k, v]) => <div key={k}><dt className="text-ink-3">{k}</dt><dd className="mt-0.5 break-words">{v}</dd></div>)}</dl></section>
          <section className="card">
            <CardHead title="Internal notes" />
            <div className="p-5">
              <NoteForm id={lead.id} />
              {notes.length > 0 && <ul className="mt-5 space-y-4">{notes.map((n) => <li key={n.id} className="text-sm"><p className="whitespace-pre-wrap">{n.content}</p><p className="mt-1 text-xs text-ink-3">{n.profiles?.full_name ?? "System"}, {ago(n.created_at, tz)}</p></li>)}</ul>}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
