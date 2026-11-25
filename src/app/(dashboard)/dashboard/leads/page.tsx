import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LeadFilters } from "@/components/leads/LeadFilters";
import { Avatar, Badge, Empty, PageHeader, Pager } from "@/components/ui";
import { pageSession } from "@/lib/supabase/session";
import { sourceLabel, titleCase } from "@/lib/utils/format";
import { ago, formatDateTime } from "@/lib/utils/time";
import { leadQuery } from "@/lib/validation";
import { dashboardStats, listServices } from "@/services/business";
import { listLeads, PAGE_SIZE } from "@/services/leads";
import { LEAD_STATUSES } from "@/types";

export const metadata: Metadata = { title: "Leads" };

export default async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const clean = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string" && v !== "")) as Record<string, string>;
  const q = leadQuery.parse(clean);
  const { db, business } = await pageSession();
  const tz = business.timezone;
  const [{ leads, total }, services, stats] = await Promise.all([listLeads(db, business.id, q), listServices(db, business.id), dashboardStats(db)]);
  const url = (o: Record<string, string | undefined>) => `/dashboard/leads?${new URLSearchParams(Object.entries({ ...clean, ...o }).filter((e): e is [string, string] => Boolean(e[1])))}`;
  const filtered = Boolean(q.q || q.status || q.service);
  return (
    <>
      <PageHeader title="Leads" description={`${total} ${filtered ? "matching" : "in total"}`} />
      <nav aria-label="Lead status" className="mb-3 flex gap-1 no-scrollbar overflow-x-auto">
        {([["", "All", stats.total], ...LEAD_STATUSES.map((s) => [s, titleCase(s), stats[s]] as const)] as const).map(([v, label, n]) => {
          const on = (q.status ?? "") === v;
          return <Link key={label} href={url({ status: v || undefined, page: undefined })} aria-current={on ? "page" : undefined} className={`flex h-8 items-center gap-2 rounded-md px-3 text-sm whitespace-nowrap ${on ? "bg-ink font-medium text-white" : "text-ink-2 hover:bg-sunken"}`}>{label} <span className={`text-xs tabular-nums ${on ? "text-white/75" : "text-ink-3"}`}>{n}</span></Link>;
        })}
      </nav>
      <div className="card overflow-hidden">
        <LeadFilters services={services.map((s) => ({ id: s.id, name: s.name }))} />
        {leads.length ? (
          <>
            <table className="hidden w-full md:table">
              <thead className="border-b border-line bg-canvas"><tr>{["Customer", "Contact", "Requested work", "Status", "Received"].map((h) => <th key={h} scope="col" className="th">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {leads.map((l) => (
                  <tr key={l.id} className="relative hover:bg-canvas">
                    <td className="td"><span className="flex items-center gap-3"><Avatar name={l.customer_name} /><Link href={`/dashboard/leads/${l.id}`} className="font-medium after:absolute after:inset-0">{l.customer_name}</Link></span></td>
                    <td className="td text-ink-2"><span className="block">{l.email}</span><span className="block text-ink-3">{l.phone}</span></td>
                    <td className="td max-w-64"><span className="block truncate">{l.services?.name ?? "General enquiry"}</span><span className="block truncate text-ink-3">{l.description}</span></td>
                    <td className="td"><Badge value={l.status} /></td>
                    <td className="td whitespace-nowrap text-ink-2"><span className="block" title={formatDateTime(l.created_at, tz)}>{ago(l.created_at, tz)}</span><span className="block text-ink-3">{sourceLabel(l.source)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-line md:hidden">
              {leads.map((l) => (
                <li key={l.id}><Link href={`/dashboard/leads/${l.id}`} className="flex items-start gap-3 px-4 py-3.5 text-sm">
                  <Avatar name={l.customer_name} />
                  <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate font-medium">{l.customer_name}</span><Badge value={l.status} /></span><span className="mt-0.5 block truncate">{l.services?.name ?? "General enquiry"}</span><span className="block truncate text-ink-3">{l.description}</span><span className="mt-1 block text-xs text-ink-3">{ago(l.created_at, tz)}, {sourceLabel(l.source)}</span></span>
                </Link></li>
              ))}
            </ul>
          </>
        ) : (
          <Empty icon={Inbox} title={filtered ? "No leads match" : "No leads yet"} action={filtered ? <Link href="/dashboard/leads" className="btn btn-secondary">Clear filters</Link> : undefined}>
            {filtered ? "Try a different search or status." : "Enquiries from your customer chat will appear here."}
          </Empty>
        )}
        <Pager page={q.page} total={total} size={PAGE_SIZE} href={(p) => url({ page: String(p) })} />
      </div>
    </>
  );
}
