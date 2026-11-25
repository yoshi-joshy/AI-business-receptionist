export function priceLabel(from: number | null, to: number | null): string {
  const f = (n: number) => `$${n.toLocaleString("en", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  if (from !== null && to !== null) return from === to ? f(from) : `${f(from)} to ${f(to)}`;
  if (from !== null) return `From ${f(from)}`;
  if (to !== null) return `Up to ${f(to)}`;
  return "Price on request";
}
export const durationLabel = (m: number) =>
  m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
export const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
export const reference = (id: string) => id.slice(0, 8).toUpperCase();
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((w) => w[0]!).filter((_, i, a) => i === 0 || i === a.length - 1).join("").toUpperCase() || "?";
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const sourceLabel = (s: string) => (s === "ai_chat" ? "Website chat" : titleCase(s));
