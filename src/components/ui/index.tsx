import type { LucideIcon } from "lucide-react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { initials, titleCase } from "@/lib/utils/format";

const TONES: Record<string, string> = {
  new: "bg-sky-600",
  contacted: "bg-indigo-500",
  qualified: "bg-violet-600",
  quoted: "bg-accent",
  converted: "bg-emerald-600",
  confirmed: "bg-emerald-600",
  delivered: "bg-emerald-600",
  active: "bg-emerald-600",
  requested: "bg-accent",
  pending: "bg-accent",
  failed: "bg-red-600",
};

/** Colour is a secondary cue; the status is always written out. */
export function Badge({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink">
      <span aria-hidden className={`size-1.5 rounded-full ${TONES[value] ?? "bg-ink-3/60"}`} />
      {titleCase(value)}
    </span>
  );
}

export function Avatar({ name, large }: { name: string; large?: boolean }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-dark ${large ? "size-12 text-base" : "size-8 text-xs"}`}>
      {initials(name)}
    </span>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-7 font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-2">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function CardHead({ title, href, link }: { title: string; href?: string; link?: string }) {
  return (
    <div className="card-head">
      <h2 className="text-sm font-semibold">{title}</h2>
      {href && <Link href={href} className="text-[13px] font-medium text-brand hover:underline">{link}</Link>}
    </div>
  );
}

export function Empty({ title, icon: Icon, children, action }: { title: string; icon?: LucideIcon; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {Icon && <span aria-hidden className="mb-3 grid size-10 place-items-center rounded-full bg-sunken text-ink-3"><Icon size={18} /></span>}
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-ink-3">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1.5 block text-xs text-ink-3">{hint}</span>}
      {error && <span role="alert" className="mt-1.5 block text-xs text-red-700">{error}</span>}
    </label>
  );
}

export function Notice({ tone, children }: { tone: "error" | "success"; children: React.ReactNode }) {
  const Icon = tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <p role={tone === "error" ? "alert" : "status"}
      className={`flex gap-2 rounded-md border px-3 py-2.5 text-sm ${tone === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
      <Icon size={16} aria-hidden className="mt-0.5 shrink-0" /> <span>{children}</span>
    </p>
  );
}

export function Pager({ page, total, size, href }: { page: number; total: number; size: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages === 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between border-t border-line px-4 py-3 text-sm text-ink-2">
      <span>Page {page} of {pages}</span>
      <span className="flex gap-2">
        {page > 1 && <Link className="btn btn-sm btn-secondary" href={href(page - 1)}>Previous</Link>}
        {page < pages && <Link className="btn btn-sm btn-secondary" href={href(page + 1)}>Next</Link>}
      </span>
    </nav>
  );
}
