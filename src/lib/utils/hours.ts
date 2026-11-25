import { DateTime } from "luxon";

const KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
type Hours = Partial<Record<(typeof KEYS)[number], { open: string; close: string }[]>>;
interface Input {
  timezone: string;
  business_hours: unknown;
  closed_dates: string[];
}

const short = (t: string) => DateTime.fromFormat(t, "HH:mm").toFormat("h:mm a").replace(":00", "").toLowerCase();
const label = (list: { open: string; close: string }[] | undefined) =>
  list?.length ? list.map((i) => `${short(i.open)} to ${short(i.close)}`).join(", ") : "Closed";

/** Opening hours for display, plus whether the business is open right now. */
export function openingHours(b: Input, now = DateTime.now()) {
  const local = now.setZone(b.timezone);
  const hours = (b.business_hours ?? {}) as Hours;
  const closedToday = b.closed_dates.includes(local.toISODate()!);
  const today = closedToday ? [] : (hours[KEYS[local.weekday - 1]!] ?? []);
  const time = local.toFormat("HH:mm");
  const current = today.find((i) => i.open <= time && time < i.close);
  const later = today.find((i) => i.open > time);
  return {
    open: Boolean(current),
    status: current ? `Open until ${short(current.close)}` : later ? `Opens at ${short(later.open)}` : "Closed now",
    week: KEYS.map((k, i) => ({
      day: DateTime.fromObject({ weekday: (i + 1) as 1 }).toFormat("cccc"),
      label: i === local.weekday - 1 && closedToday ? "Closed today" : label(hours[k]),
      today: i === local.weekday - 1,
    })),
  };
}

/** Earliest opening and latest closing hour across the week, for the calendar axis. */
export function hourRange(business_hours: unknown): [number, number] {
  const all = Object.values((business_hours ?? {}) as Hours).flat().filter(Boolean) as { open: string; close: string }[];
  if (!all.length) return [8, 18];
  return [Math.min(...all.map((i) => Number(i.open.slice(0, 2)))), Math.max(...all.map((i) => Math.ceil(Number(i.close.slice(0, 2)) + Number(i.close.slice(3)) / 60)))];
}
export const intervalsFor = (business_hours: unknown, weekday: number) => ((business_hours ?? {}) as Hours)[KEYS[weekday - 1]!] ?? [];
