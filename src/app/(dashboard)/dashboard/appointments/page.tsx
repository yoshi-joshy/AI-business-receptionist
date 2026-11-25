import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { DateTime } from "luxon";
import type { Metadata } from "next";
import Link from "next/link";
import { AppointmentDrawer } from "@/components/appointments/AppointmentDrawer";
import { WeekCalendar } from "@/components/appointments/WeekCalendar";
import { Avatar, Badge, Empty, PageHeader } from "@/components/ui";
import { AppError } from "@/lib/errors";
import { pageSession } from "@/lib/supabase/session";
import { titleCase } from "@/lib/utils/format";
import { formatTime, inZone } from "@/lib/utils/time";
import { uuid } from "@/lib/validation";
import { getAppointment, listAppointments, type AppointmentDetail } from "@/services/appointments";
import { APPOINTMENT_STATUSES } from "@/types";

export const metadata: Metadata = { title: "Appointments" };

export default async function Appointments({ searchParams }: { searchParams: Promise<{ view?: string; week?: string; status?: string; open?: string }> }) {
  const p = await searchParams;
  const { db, business } = await pageSession();
  const tz = business.timezone;
  const now = DateTime.now().setZone(tz);
  const list = p.view === "list";
  const openId = uuid.safeParse(p.open);
  const opened = openId.success
    ? await getAppointment(db, business.id, openId.data).catch((e) => { if (e instanceof AppError && e.status === 404) return null; throw e; })
    : null;

  const status = APPOINTMENT_STATUSES.find((s) => s === p.status);
  const wanted = p.week ? DateTime.fromISO(p.week, { zone: tz }) : opened ? inZone(opened.scheduled_start, tz) : now;
  const start = (wanted.isValid ? wanted : now).startOf("week");
  const base = list ? `/dashboard/appointments?view=list${status ? `&status=${status}` : ""}` : `/dashboard/appointments?week=${start.toISODate()}`;
  const href = (id: string) => `${base}&open=${id}`;

  const tab = (on: boolean, to: string, label: string) => <Link href={to} aria-current={on ? "page" : undefined} className={`grid h-8 place-items-center rounded px-3 text-sm ${on ? "bg-white font-medium shadow-raise" : "text-ink-2 hover:text-ink"}`}>{label}</Link>;
  return (
    <>
      <PageHeader title="Appointments" description={`Times shown in ${tz}`}>
        <div className="flex rounded-md bg-line/70 p-0.5">{tab(!list, "/dashboard/appointments", "Calendar")}{tab(list, "/dashboard/appointments?view=list", "List")}</div>
      </PageHeader>
      {list ? <ListView items={await listAppointments(db, business.id, { status, descending: true })} status={status} tz={tz} now={now} href={href} /> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Link aria-label="Previous week" className="btn btn-secondary btn-icon" href={`/dashboard/appointments?week=${start.minus({ weeks: 1 }).toISODate()}`}><ChevronLeft size={16} aria-hidden /></Link>
            <Link aria-label="Next week" className="btn btn-secondary btn-icon" href={`/dashboard/appointments?week=${start.plus({ weeks: 1 }).toISODate()}`}><ChevronRight size={16} aria-hidden /></Link>
            <Link className="btn btn-secondary" href="/dashboard/appointments">Today</Link>
            <span className="ml-1 font-medium">{start.toFormat("d LLL")} to {start.plus({ days: 6 }).toFormat("d LLL yyyy")}</span>
          </div>
          <WeekCalendar days={Array.from({ length: 7 }, (_, i) => start.plus({ days: i }))} now={now} timezone={tz} hours={business.business_hours} closed={business.closed_dates} href={href}
            items={(await listAppointments(db, business.id, { from: start.toUTC().toISO()!, to: start.plus({ days: 7 }).toUTC().toISO()! })).filter((a) => a.status !== "cancelled")} />
        </>
      )}
      {opened && <AppointmentDrawer key={opened.id} a={opened} timezone={tz} back={base} />}
    </>
  );
}

interface ListProps { items: AppointmentDetail[]; status?: string; tz: string; now: DateTime; href: (id: string) => string }
function ListView({ items, status, tz, now, href }: ListProps) {
  const upcoming = items.filter((a) => inZone(a.scheduled_end, tz) >= now).reverse();
  const past = items.filter((a) => inZone(a.scheduled_end, tz) < now);
  return (
    <>
      <nav aria-label="Appointment status" className="no-scrollbar mb-4 flex gap-1 overflow-x-auto">
        {[undefined, ...APPOINTMENT_STATUSES].map((s) => <Link key={s ?? "all"} aria-current={s === status ? "page" : undefined} href={`/dashboard/appointments?view=list${s ? `&status=${s}` : ""}`} className={`grid h-8 place-items-center rounded-md px-3 text-sm ${s === status ? "bg-ink font-medium text-white" : "text-ink-2 hover:bg-sunken"}`}>{s ? titleCase(s) : "All"}</Link>)}
      </nav>
      {items.length ? (
        <div className="space-y-6">
          {([["Upcoming", upcoming], ["Past", past]] as const).map(([name, group]) => group.length > 0 && (
            <section key={name}>
              <h2 className="mb-2 text-sm font-semibold">{name}</h2>
              <ul className="card divide-y divide-line overflow-hidden">
                {group.map((a) => {
                  const d = inZone(a.scheduled_start, tz);
                  return (
                    <li key={a.id}><Link href={href(a.id)} scroll={false} className="flex items-center gap-4 px-4 py-3 text-sm hover:bg-sunken">
                      <span className="w-12 shrink-0 text-center"><span className="block text-xs text-ink-3">{d.toFormat("LLL")}</span><span className="block text-lg leading-5 font-semibold">{d.day}</span><span className="block text-xs text-ink-3">{d.toFormat("ccc")}</span></span>
                      <span className="hidden sm:block"><Avatar name={a.leads?.customer_name ?? ""} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.leads?.customer_name}</span><span className="block truncate text-ink-3">{formatTime(a.scheduled_start, tz)} to {formatTime(a.scheduled_end, tz)}, {a.services?.name}</span></span>
                      <Badge value={a.status} />
                    </Link></li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : <div className="card"><Empty icon={CalendarDays} title="No appointments">{status ? "Nothing with this status." : "Bookings from chat or your team will appear here."}</Empty></div>}
    </>
  );
}
