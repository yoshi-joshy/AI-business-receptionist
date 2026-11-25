"use client";

import { CalendarDays, Check, ExternalLink, Inbox, LayoutDashboard, Link2, LogOut, Menu, MessagesSquare, Settings, Wrench, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui";
import { ToastProvider } from "@/components/ui/Feedback";
import { initials, titleCase } from "@/lib/utils/format";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/leads", label: "Leads", icon: Inbox, note: "new" },
  { href: "/dashboard/conversations", label: "Conversations", icon: MessagesSquare },
  { href: "/dashboard/appointments", label: "Appointments", icon: CalendarDays, note: "to confirm" },
  { href: "/dashboard/services", label: "Services", icon: Wrench },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

interface Props {
  business: string;
  slug: string;
  user: string;
  role: string;
  counts: Record<string, number>;
  children: React.ReactNode;
}

export function Shell({ business, slug, user, role, counts, children }: Props) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/chat/${slug}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked; the link beside it still opens */ }
  }
  const mark = <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-md bg-brand text-xs font-semibold text-white">{initials(business)}</span>;
  return (
    <ToastProvider>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <div className="min-h-dvh lg:pl-60">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-panel px-4 py-2.5 lg:hidden">
          <button className="btn btn-ghost btn-icon" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="sidebar" aria-label="Open menu"><Menu size={18} aria-hidden /></button>
          {mark}<span className="truncate text-sm font-semibold">{business}</span>
        </header>
        {open && <div className="fixed inset-0 z-20 bg-ink/45 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
        <aside id="sidebar" className={`fixed inset-y-0 left-0 z-30 w-60 flex-col border-r border-line bg-panel ${open ? "flex" : "hidden"} lg:flex`}>
          <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
            {mark}<span className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">{business}</span>
            <button className="btn btn-ghost btn-icon lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={17} aria-hidden /></button>
          </div>
          <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto px-2.5">
            {NAV.map(({ href, label, icon: Icon, note }) => {
              const active = href === "/dashboard" ? path === href : path.startsWith(href);
              const n = counts[href] ?? 0;
              return (
                <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={() => setOpen(false)}
                  className={`flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm ${active ? "bg-brand-soft font-medium text-brand-dark" : "text-ink-2 hover:bg-sunken hover:text-ink"}`}>
                  <Icon size={17} aria-hidden /> <span className="flex-1">{label}</span>
                  {n > 0 && <span className="rounded bg-accent-soft px-1.5 text-xs font-medium text-ink tabular-nums">{n > 99 ? "99+" : n}<span className="sr-only"> {note}</span></span>}
                </Link>
              );
            })}
          </nav>
          <div className="mx-2.5 mb-2.5 rounded-md border border-line p-2.5">
            <div className="flex justify-between px-1 text-xs"><span className="font-medium text-ink-2">Customer chat</span><a href={`/b/${slug}`} target="_blank" rel="noreferrer" className="text-brand hover:underline">View website</a></div>
            <div className="mt-2 flex gap-1.5">
              <a href={`/chat/${slug}`} target="_blank" rel="noreferrer" className="btn btn-sm btn-secondary flex-1"><ExternalLink size={13} aria-hidden /> Open</a>
              <button onClick={copy} className="btn btn-sm btn-secondary flex-1">{copied ? <Check size={13} aria-hidden /> : <Link2 size={13} aria-hidden />} {copied ? "Copied" : "Copy"}</button>
            </div>
          </div>
          <div className="flex items-center gap-2.5 border-t border-line px-3 py-3">
            <Avatar name={user} />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{user}</p><p className="text-xs text-ink-3">{titleCase(role)}</p></div>
            <form action="/auth/signout" method="post"><button aria-label="Sign out" title="Sign out" className="btn btn-ghost btn-icon"><LogOut size={16} aria-hidden /></button></form>
          </div>
        </aside>
        <main id="content" className="mx-auto max-w-6xl px-4 py-6 sm:px-8 lg:py-9">{children}</main>
      </div>
    </ToastProvider>
  );
}
