import { ArrowRight, CalendarDays, CheckCircle2, Circle, Inbox } from "lucide-react";
import { DateTime } from "luxon";
import Link from "next/link";
import { QuickConfirm } from "@/components/appointments/QuickConfirm";
import { DailyBars, StatusBars } from "@/components/dashboard/Charts";
import { Avatar, Badge, CardHead, Empty } from "@/components/ui";
import { pageSession } from "@/lib/supabase/session";
import { ago, formatDateTime } from "@/lib/utils/time";
import { listAppointments } from "@/services/appointments";
import { dashboardStats, listActiveServices } from "@/services/business";
import { listLeads } from "@/services/leads";
import { LEAD_STATUSES } from "@/types";

export default async function Overview() {
  const { db, business, profile } = await pageSession();
  const tz = business.timezone;
  const [stats, recent, fresh, upcoming, services] = await Promise.all([
    dashboardStats(db),
    listLeads(db, business.id, { sort: "newest", page: 1 }),
    listLeads(db, business.id, { sort: "oldest", page: 1, status: "new" }),
    listAppointments(db, business.id, { from: new Date().toISOString(), limit: 50 }),
    listActiveServices(db, business.id),
  ]);
  const requests = upcoming.filter((a) => a.status === "requested");
  const next = upcoming.filter((a) => a.status === "confirmed").slice(0, 5);
  const sum = (list: { count: number }[]) => list.reduce((a, d) => a + d.count, 0);
  const week = sum(stats.daily.slice(-7)), prior = sum(stats.daily.slice(0, -7));
  const hour = DateTime.now().setZone(tz).hour;
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const tiles = [
    ["Total leads", stats.total, "/dashboard/leads", week === prior ? `${week} this week` : `${week} this week, ${prior} the week before`],
    ["New", stats.new, "/dashboard/leads?status=new", "Waiting for a reply"],
    ["Qualified", stats.qualified, "/dashboard/leads?status=qualified", "Ready to quote"],
    ["Converted", stats.converted, "/dashboard/leads?status=converted", stats.total ? `${Math.round((stats.converted / stats.total) * 100)}% of all leads` : "No leads yet"],
    ["Upcoming", stats.upcoming, "/dashboard/appointments", "Appointments booked"],
  ] as const;
  const setup = [
    { done: services.length > 0, label: "Add the services you offer", href: "/dashboard/services" },
    { done: Boolean(business.email), label: "Set the email that receives enquiries", href: "/dashboard/settings" },
    { done: Boolean(business.phone && business.description), label: "Complete your business details", href: "/dashboard/settings" },
    { done: stats.total > 0, label: "Try a test enquiry in the customer chat", href: `/chat/${business.slug}` },
  ];
  const showSetup = profile.role === "owner" && setup.some((s) => !s.done);
  const attention = requests.length + fresh.total;
  return (
    <>
      <h1 className="text-[22px] leading-7 font-semibold tracking-tight">{greeting}{profile.full_name && `, ${profile.full_name.split(" ")[0]}`}</h1>
      <p className="mt-1 text-sm text-ink-2">{DateTime.now().setZone(tz).toFormat("cccc d LLLL")}</p>

      {showSetup && (
        <section className="card mt-6">
          <CardHead title={`Get set up (${setup.filter((s) => s.done).length} of ${setup.length} done)`} />
          <ul className="grid sm:grid-cols-2">
            {setup.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className="flex items-center gap-2.5 px-5 py-3 text-sm hover:bg-sunken">
                  {s.done ? <CheckCircle2 size={17} className="shrink-0 text-brand" aria-label="Done" /> : <Circle size={17} className="shrink-0 text-ink-3" aria-label="To do" />}
                  <span className={s.done ? "text-ink-3 line-through" : "font-medium"}>{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="card mt-6 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map(([label, value, href, hint]) => (
          <Link key={label} href={href} className="bg-panel px-5 py-4 last:col-span-2 hover:bg-sunken sm:last:col-span-1">
            <p className="text-sm text-ink-2">{label}</p>
            <p className="mt-1 text-[28px] leading-8 font-semibold tracking-tight tabular-nums">{value}</p>
            <p className="mt-1 text-xs text-ink-3">{hint}</p>
          </Link>
        ))}
      </div>

      <section className="card mt-4">
        <div className="card-head"><h2 className="text-sm font-semibold">Needs attention</h2>{attention > 0 && <span className="rounded bg-accent-soft px-1.5 text-xs font-medium tabular-nums">{attention}</span>}</div>
        {attention ? (
          <ul className="divide-y divide-line">
            {requests.slice(0, 4).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <CalendarDays size={17} aria-hidden className="text-ink-3" />
                <Link href={`/dashboard/appointments?open=${a.id}`} className="min-w-0 flex-1 basis-48 hover:underline"><span className="font-medium">{a.leads?.customer_name}</span> requested {a.services?.name}<span className="block text-ink-3">{formatDateTime(a.scheduled_start, tz)}</span></Link>
                <QuickConfirm id={a.id} name={a.leads?.customer_name ?? ""} />
              </li>
            ))}
            {fresh.leads.slice(0, 4).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <Inbox size={17} aria-hidden className="text-ink-3" />
                <div className="min-w-0 flex-1 basis-48"><span className="font-medium">{l.customer_name}</span> is waiting for a reply<span className="block text-ink-3">{l.services?.name ?? "General enquiry"}, {ago(l.created_at, tz)}</span></div>
                <Link href={`/dashboard/leads/${l.id}`} className="btn btn-sm btn-secondary">Review <ArrowRight size={14} aria-hidden /></Link>
              </li>
            ))}
          </ul>
        ) : <Empty icon={CheckCircle2} title="You are all caught up">New enquiries and appointment requests will appear here.</Empty>}
      </section>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="card min-w-0"><CardHead title="Enquiries, last 14 days" /><div className="p-5"><DailyBars data={stats.daily} /></div></section>
        <section className="card min-w-0"><CardHead title="Leads by status" /><div className="p-5"><StatusBars data={LEAD_STATUSES.map((s) => [s, stats[s]])} /></div></section>
        <section className="card min-w-0">
          <CardHead title="Recent enquiries" href="/dashboard/leads" link="View all" />
          {recent.leads.length ? (
            <ul className="divide-y divide-line">
              {recent.leads.slice(0, 5).map((l) => (
                <li key={l.id}><Link href={`/dashboard/leads/${l.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-sunken">
                  <Avatar name={l.customer_name} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{l.customer_name}</span><span className="block truncate text-ink-3">{l.services?.name ?? l.description}, {ago(l.created_at, tz)}</span></span><Badge value={l.status} />
                </Link></li>
              ))}
            </ul>
          ) : <Empty icon={Inbox} title="No enquiries yet">Share your chat link to start receiving enquiries.</Empty>}
        </section>
        <section className="card min-w-0">
          <CardHead title="Next appointments" href="/dashboard/appointments" link="Open calendar" />
          {next.length ? (
            <ul className="divide-y divide-line">
              {next.map((a) => (
                <li key={a.id}><Link href={`/dashboard/appointments?open=${a.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-sunken">
                  <Avatar name={a.leads?.customer_name ?? ""} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.leads?.customer_name}</span><span className="block truncate text-ink-3">{a.services?.name}</span></span><span className="text-right text-ink-2">{formatDateTime(a.scheduled_start, tz)}</span>
                </Link></li>
              ))}
            </ul>
          ) : <Empty icon={CalendarDays} title="No confirmed appointments" />}
        </section>
      </div>
    </>
  );
}
