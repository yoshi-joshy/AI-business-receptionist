"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

export function LeadFilters({ services }: { services: { id: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const current = params.get("q") ?? "";
  const [q, setQ] = useState(current);

  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    next.delete("page");
    start(() => router.replace(`${path}?${next}`, { scroll: false }));
  }
  useEffect(() => {
    if (q.trim() === current) return;
    const t = setTimeout(() => set("q", q.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing should trigger a search
  }, [q]);

  return (
    <div role="search" className="flex flex-wrap gap-2 border-b border-line p-3">
      <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-60">
        <Search size={15} aria-hidden className={`absolute top-2.5 left-3 text-ink-3 ${pending ? "animate-pulse" : ""}`} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone or details" aria-label="Search leads" className="field pl-9" />
      </div>
      <select aria-label="Service" value={params.get("service") ?? ""} onChange={(e) => set("service", e.target.value)} className="field w-auto min-w-0 flex-1 sm:max-w-52 sm:flex-none">
        <option value="">All services</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <select aria-label="Sort" value={params.get("sort") ?? "newest"} onChange={(e) => set("sort", e.target.value === "newest" ? "" : e.target.value)} className="field w-auto flex-1 sm:flex-none">
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
      </select>
    </div>
  );
}
