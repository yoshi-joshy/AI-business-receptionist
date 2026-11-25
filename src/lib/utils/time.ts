import { DateTime } from "luxon";

/** Accepts database or JS timestamps. */
export function inZone(iso: string, zone: string) {
  const t = DateTime.fromISO(iso, { zone, setZone: false });
  return t.isValid ? t : DateTime.fromJSDate(new Date(iso), { zone });
}
export const formatDateTime = (iso: string, zone: string) => inZone(iso, zone).toFormat("ccc d LLL yyyy, h:mm a");
export const formatLong = (iso: string, zone: string) => inZone(iso, zone).toFormat("cccc d LLLL yyyy 'at' h:mm a (ZZZZ)");
export const formatDate = (iso: string, zone: string) => inZone(iso, zone).toFormat("d LLL yyyy");
export const formatTime = (iso: string, zone: string) => inZone(iso, zone).toFormat("h:mm a");

/** "just now", "12 min ago", "3 h ago", "2 days ago", then a date. */
export function ago(iso: string, zone: string, now = DateTime.now()) {
  const m = Math.floor(now.diff(inZone(iso, zone), "minutes").minutes);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  if (m < 10_080) return `${Math.floor(m / 1440)} day${m < 2880 ? "" : "s"} ago`;
  return formatDate(iso, zone);
}
