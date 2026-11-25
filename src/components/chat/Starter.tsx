"use client";

import { ArrowRight, CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FIRST_MESSAGE } from "./Chat";

/** Hands the first message to the chat page without putting it in the URL. */
function useStart(slug: string) {
  const router = useRouter();
  return (text: string) => {
    try { sessionStorage.setItem(FIRST_MESSAGE, text); } catch { /* chat still opens, just empty */ }
    router.push(`/chat/${slug}`);
  };
}

export function Starter({ slug, suggestions }: { slug: string; suggestions: string[] }) {
  const start = useStart(slug);
  const [text, setText] = useState("");
  return (
    <div>
      <form method="post" onSubmit={(e) => { e.preventDefault(); if (text.trim()) start(text.trim()); }} className="flex items-center gap-2 rounded-[10px] bg-white p-2 text-ink shadow-float focus-within:ring-3 focus-within:ring-accent">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="What do you need help with?" placeholder="Describe what needs doing"
          className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-ink-3" />
        <button className="btn btn-primary h-11 px-4" aria-label="Start chat"><span className="hidden sm:inline">Start chat</span> <ArrowRight size={17} aria-hidden /></button>
      </form>
      {suggestions.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {suggestions.map((s) => <button key={s} onClick={() => start(s)} className="rounded-md border border-white/30 px-3 py-1.5 text-sm text-white hover:bg-white/10 focus-visible:outline-white">{s}</button>)}
        </div>
      )}
    </div>
  );
}

export function AskButton({ slug, message, children, label }: { slug: string; message: string; children: React.ReactNode; label: string }) {
  const start = useStart(slug);
  return <button aria-label={label} onClick={() => start(message)} className="btn btn-sm btn-secondary">{children}</button>;
}

export function OpeningButton({ slug, day, time }: { slug: string; day: string; time: string }) {
  const start = useStart(slug);
  return (
    <button onClick={() => start(`I'd like to book a visit on ${day} at ${time}.`)} className="flex w-full items-center gap-3 rounded-md border border-white/25 px-4 py-3 text-left hover:bg-white/10 focus-visible:outline-white">
      <CalendarPlus size={18} aria-hidden className="shrink-0 text-accent" />
      <span className="flex-1">{day}</span><span className="font-semibold tabular-nums">{time}</span>
    </button>
  );
}
