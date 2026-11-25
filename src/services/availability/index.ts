import "server-only";
import { DateTime } from "luxon";
import { AppError, fromDb } from "@/lib/errors";
import { formatLong } from "@/lib/utils/time";
import type { Business, Db } from "@/types";

export interface Slot {
  start: string;
  end: string;
  label: string;
}

/** Open slots from the database, which applies hours, closures, notice, buffer and existing bookings. */
export async function slotsOn(db: Db, business: Business, date: string, minutes: number): Promise<Slot[]> {
  const { data, error } = await db.rpc("get_available_slots", { p_business_id: business.id, p_date: date, p_duration_minutes: minutes });
  if (error) throw fromDb(error);
  const iso = (v: string) => DateTime.fromISO(v, { zone: business.timezone }).toISO({ suppressMilliseconds: true })!;
  return data.map((s) => ({ start: iso(s.slot_start), end: iso(s.slot_end), label: formatLong(s.slot_start, business.timezone) }));
}

const WINDOWS: Record<string, [number, number]> = { morning: [0, 720], afternoon: [720, 1020], evening: [1020, 1440] };

const minuteOfDay = (s: Slot, zone: string) => {
  const t = DateTime.fromISO(s.start, { zone });
  return t.hour * 60 + t.minute;
};

/** Narrows to the preference; falls back to the day's full list when nothing matches. */
export function applyPreference(slots: Slot[], preferred: string | undefined, zone: string, limit = 8) {
  if (!preferred || preferred === "any") return { slots: spread(slots, limit), matches: slots.length > 0 };
  const window = WINDOWS[preferred];
  if (window) {
    const hit = slots.filter((s) => minuteOfDay(s, zone) >= window[0] && minuteOfDay(s, zone) < window[1]);
    return hit.length ? { slots: spread(hit, limit), matches: true } : { slots: spread(slots, limit), matches: false };
  }
  const [h, m] = preferred.split(":").map(Number);
  const target = h! * 60 + m!;
  const near = [...slots]
    .sort((a, b) => Math.abs(minuteOfDay(a, zone) - target) - Math.abs(minuteOfDay(b, zone) - target))
    .slice(0, limit)
    .sort((a, b) => a.start.localeCompare(b.start));
  return { slots: near, matches: near.some((s) => minuteOfDay(s, zone) === target) };
}

/** Evenly samples a long list so the whole day is represented. */
function spread(slots: Slot[], limit: number) {
  if (slots.length <= limit) return slots;
  return Array.from({ length: limit }, (_, i) => slots[Math.round((i * (slots.length - 1)) / (limit - 1))]!);
}

export async function findSlots(db: Db, business: Business, q: { serviceId: string; date: string; preferred?: string }) {
  const { data: service, error } = await db
    .from("services").select("estimated_duration").eq("id", q.serviceId).eq("business_id", business.id).eq("active", true).maybeSingle();
  if (error) throw fromDb(error);
  if (!service) throw new AppError("service_not_found", 422, "That service is not available.");
  const minutes = service.estimated_duration;
  const picked = applyPreference(await slotsOn(db, business, q.date, minutes), q.preferred, business.timezone);

  const alternatives: Slot[] = [];
  if (!picked.slots.length) {
    const today = DateTime.now().setZone(business.timezone).startOf("day");
    const requested = DateTime.fromISO(q.date, { zone: business.timezone });
    const from = requested < today ? today.minus({ days: 1 }) : requested;
    for (let i = 1; i <= 14 && alternatives.length < 6; i++) {
      const day = from.plus({ days: i }).toISODate()!;
      alternatives.push(...spread(await slotsOn(db, business, day, minutes), 3));
    }
  }
  return { durationMinutes: minutes, matchesPreference: picked.matches, slots: picked.slots, alternatives };
}

/** The first free time on each of the next few open days, for the public home page. */
export async function nextOpenings(db: Db, business: Business, minutes: number, days = 3): Promise<Slot[]> {
  const out: Slot[] = [];
  const today = DateTime.now().setZone(business.timezone);
  for (let i = 0; i < 10 && out.length < days; i++) {
    const [first] = await slotsOn(db, business, today.plus({ days: i }).toISODate()!, minutes);
    if (first) out.push(first);
  }
  return out;
}
