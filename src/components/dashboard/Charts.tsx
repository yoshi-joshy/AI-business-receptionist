import { titleCase } from "@/lib/utils/format";

/** Single series, so no legend: the card title names it. Hover or focus a bar for its value. */
export function DailyBars({ data }: { data: { date: string; count: number }[] }) {
  const peak = Math.max(0, ...data.map((d) => d.count));
  const top = Math.max(2, Math.ceil(peak / 2) * 2);
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { ...o, timeZone: "UTC" });
  return (
    <figure className="flex gap-3">
      <div aria-hidden className="flex h-40 flex-col justify-between text-right text-xs leading-none text-ink-3 tabular-nums"><span>{top}</span><span>{top / 2}</span><span>0</span></div>
      <div className="min-w-0 flex-1">
        <div className="relative flex h-40 items-end gap-1 border-b border-line-strong">
          <div aria-hidden className="absolute inset-x-0 top-0 border-t border-line" /><div aria-hidden className="absolute inset-x-0 top-1/2 border-t border-line" />
          {data.map((d) => (
            <div key={d.date} tabIndex={0} role="img" aria-label={`${day(d.date, { day: "numeric", month: "short" })}: ${d.count} enquiries`} className="group relative flex h-full flex-1 items-end justify-center">
              <div className="w-full max-w-5 rounded-t bg-brand group-hover:bg-brand-dark" style={{ height: `${(d.count / top) * 100}%` }} />
              <span className="pointer-events-none absolute -top-2 z-10 hidden rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block group-focus:block">{day(d.date, { weekday: "short", day: "numeric", month: "short" })}: <b>{d.count}</b></span>
            </div>
          ))}
        </div>
        <div aria-hidden className="mt-1.5 flex gap-1 text-xs text-ink-3">{data.map((d, i) => <span key={d.date} className="flex-1 text-center">{i % 2 ? "" : day(d.date, { day: "numeric" })}</span>)}</div>
      </div>
    </figure>
  );
}

export function StatusBars({ data }: { data: [string, number][] }) {
  const max = Math.max(1, ...data.map(([, n]) => n));
  const total = data.reduce((a, [, n]) => a + n, 0);
  return (
    <dl className="space-y-3">
      {data.map(([name, n]) => (
        <div key={name} className="grid grid-cols-[5rem_1fr_4.5rem] items-center gap-3 text-sm">
          <dt className="text-ink-2">{titleCase(name)}</dt>
          <dd aria-hidden className="h-2 rounded bg-sunken"><div className="h-full rounded bg-brand" style={{ width: `${(n / max) * 100}%` }} /></dd>
          <dd className="text-right tabular-nums">{n} <span className="text-ink-3">({total ? Math.round((n / total) * 100) : 0}%)</span></dd>
        </div>
      ))}
    </dl>
  );
}
