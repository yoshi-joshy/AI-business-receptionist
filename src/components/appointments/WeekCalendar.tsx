import type { DateTime } from "luxon";
import Link from "next/link";
import { titleCase } from "@/lib/utils/format";
import { hourRange, intervalsFor } from "@/lib/utils/hours";
import { formatTime, inZone } from "@/lib/utils/time";
import type { AppointmentDetail } from "@/services/appointments";

const HOUR = 56; // px
const TONE: Record<string, string> = {
  requested: "border-accent bg-accent-soft border-dashed",
  confirmed: "border-brand bg-brand-soft",
  completed: "border-line-strong bg-sunken text-ink-2",
};

interface Props {
  days: DateTime[];
  now: DateTime;
  items: AppointmentDetail[];
  timezone: string;
  hours: unknown;
  closed: string[];
  href: (id: string) => string;
}

/** Requested times are dashed as well as a different colour, and every block states its status. */
export function WeekCalendar({ days, now, items, timezone, hours, closed, href }: Props) {
  let [from, to] = hourRange(hours);
  for (const a of items) {
    const s = inZone(a.scheduled_start, timezone), e = inZone(a.scheduled_end, timezone);
    from = Math.min(from, s.hour);
    to = Math.max(to, e.hour + (e.minute ? 1 : 0));
  }
  const pos = (h: number, m: number) => (h + m / 60 - from) * HOUR;
  const on = (d: DateTime) => items.filter((a) => inZone(a.scheduled_start, timezone).toISODate() === d.toISODate());
  return (
    <>
      <div className="card hidden overflow-hidden lg:block">
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b border-line">
          <span />
          {days.map((d) => {
            const today = d.hasSame(now, "day");
            return <h2 key={d.toISODate()} className={`border-l border-line px-2 py-2.5 text-center text-sm ${today ? "font-semibold" : "text-ink-2"}`}>{d.toFormat("ccc")} <span className={today ? "ml-0.5 inline-grid size-6 place-items-center rounded-full bg-brand text-xs text-white" : ""}>{d.day}</span>{today && <span className="sr-only"> today</span>}</h2>;
          })}
        </div>
        <div className="relative grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]" style={{ height: (to - from) * HOUR + 24, paddingTop: 8 }}>
          <div aria-hidden className="relative">{Array.from({ length: to - from + 1 }, (_, i) => <span key={i} className="absolute right-2 -translate-y-1/2 text-xs text-ink-3" style={{ top: i * HOUR }}>{(from + i) % 12 || 12} {from + i < 12 || from + i === 24 ? "am" : "pm"}</span>)}</div>
          {days.map((d) => {
            const open = closed.includes(d.toISODate()!) ? [] : intervalsFor(hours, d.weekday);
            return (
              <div key={d.toISODate()} className="relative border-l border-line bg-canvas">
                {open.map((o) => { const t = pos(+o.open.slice(0, 2), +o.open.slice(3)); return <div key={o.open} aria-hidden className="absolute inset-x-0 bg-panel" style={{ top: t, height: pos(+o.close.slice(0, 2), +o.close.slice(3)) - t }} />; })}
                {Array.from({ length: to - from + 1 }, (_, i) => <div key={i} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ top: i * HOUR }} />)}
                {on(d).map((a) => {
                  const s = inZone(a.scheduled_start, timezone), e = inZone(a.scheduled_end, timezone);
                  const height = Math.max(26, e.diff(s, "minutes").minutes / 60 * HOUR - 2);
                  return (
                    <Link key={a.id} href={href(a.id)} scroll={false} style={{ top: pos(s.hour, s.minute) + 1, height }} className={`absolute inset-x-1 z-10 overflow-hidden rounded border border-l-3 px-1.5 py-1 text-xs leading-4 hover:shadow-float ${TONE[a.status] ?? ""}`}>
                      <span className="block truncate font-semibold">{a.leads?.customer_name}</span>
                      <span className="block truncate">{formatTime(a.scheduled_start, timezone)}<span className={height < 56 ? "sr-only" : ""}>, {titleCase(a.status)}</span></span>
                      {height >= 64 && <span className="block truncate text-ink-2">{a.services?.name}</span>}
                    </Link>
                  );
                })}
                {d.hasSame(now, "day") && now.hour >= from && now.hour < to && <div aria-hidden className="absolute inset-x-0 z-20 border-t-2 border-red-600" style={{ top: pos(now.hour, now.minute) }} />}
              </div>
            );
          })}
        </div>
      </div>
      <div className="space-y-4 lg:hidden">
        {days.map((d) => (
          <section key={d.toISODate()}>
            <h2 className={`mb-1.5 text-sm ${d.hasSame(now, "day") ? "font-semibold" : "text-ink-2"}`}>{d.toFormat("cccc d LLL")}{d.hasSame(now, "day") && " (today)"}</h2>
            {on(d).length ? <ul className="space-y-2">{on(d).map((a) => <li key={a.id}><Link href={href(a.id)} scroll={false} className={`block rounded-md border border-l-3 px-3.5 py-2.5 text-sm ${TONE[a.status] ?? ""}`}><span className="font-semibold">{a.leads?.customer_name}</span><span className="block text-ink-2">{formatTime(a.scheduled_start, timezone)} to {formatTime(a.scheduled_end, timezone)}, {a.services?.name}</span><span className="block text-ink-2">{titleCase(a.status)}</span></Link></li>)}</ul> : <p className="text-sm text-ink-3">Nothing scheduled</p>}
          </section>
        ))}
      </div>
    </>
  );
}
