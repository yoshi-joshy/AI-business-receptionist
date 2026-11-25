"use client";

import { AlertCircle, ArrowDown, CalendarCheck, CheckCircle2, Clock, Home, LayoutDashboard, Mail, Menu, Phone, RotateCcw, SendHorizontal, Wrench } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui/Feedback";
import { api, ApiError, messageOf } from "@/lib/client-api";
import { initials, telHref } from "@/lib/utils/format";
import type { ChatMessage, Receipt } from "@/types";

export const FIRST_MESSAGE = "chat_first_message";
const MAX = 2000;

interface Props {
  slug: string;
  name: string;
  phone: string | null;
  email: string | null;
  /** Where "back" leads: this business's home page. */
  home: string;
  welcome: string;
  suggestions: string[];
  aside?: React.ReactNode;
}

export function Chat({ slug, name, phone, email, home, welcome, suggestions, aside }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [away, setAway] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const deliver = useCallback(async (id: string, text: string) => {
    setSending(true);
    setError(null);
    setFailed(null);
    try {
      // The same id on retry means the server never processes a message twice.
      const d = await api<{ messages: ChatMessage[] }>("/api/chat", "POST", { business: slug, message: text, clientMessageId: id });
      setMessages((m) => [...m, ...d.messages.filter((x) => !m.some((y) => y.id === x.id))]);
    } catch (e) {
      setError(messageOf(e));
      if (!(e instanceof ApiError && ["conversation_full", "conversation_closed"].includes(e.code))) setFailed({ id, text });
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }, [slug]);

  const send = useCallback((text: string) => {
    const id = crypto.randomUUID();
    setMessages((m) => [...m, { id, role: "user", content: text, createdAt: new Date().toISOString() }]);
    void deliver(id, text);
  }, [deliver]);

  useEffect(() => {
    const ctl = new AbortController();
    api<{ messages: ChatMessage[] }>(`/api/chat?business=${encodeURIComponent(slug)}`, "GET", undefined, ctl.signal)
      .then((d) => {
        if (ctl.signal.aborted) return;
        setMessages(d.messages);
        let first: string | null = null;
        try {
          first = sessionStorage.getItem(FIRST_MESSAGE);
          sessionStorage.removeItem(FIRST_MESSAGE);
        } catch { /* storage unavailable */ }
        if (first?.trim()) send(first.trim().slice(0, MAX));
      })
      .catch((e) => { if (!ctl.signal.aborted) setError(messageOf(e)); })
      .finally(() => { if (!ctl.signal.aborted) setLoading(false); });
    return () => ctl.abort();
  }, [slug, send]);

  const toBottom = useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  useEffect(toBottom, [messages, sending, error, loading, toBottom]);

  function submit() {
    const text = draft.trim();
    if (!text || text.length > MAX || sending || loading) return;
    setDraft("");
    send(text);
  }

  async function restart() {
    try {
      await api(`/api/chat?business=${encodeURIComponent(slug)}`, "DELETE");
      setMessages([]);
      setError(null);
      setFailed(null);
      input.current?.focus();
    } catch (e) { setError(messageOf(e)); }
  }

  const newChat = () => (messages.length ? setConfirming(true) : input.current?.focus());
  const last = messages.at(-1);
  const idle = !sending && !loading && !error;
  return (
    <div className="mx-auto flex h-dvh max-w-6xl lg:gap-6 lg:p-6">
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-panel lg:rounded-[10px] lg:border lg:border-line lg:shadow-raise">
        <header className="flex items-center gap-2 border-b border-line px-3 py-3 sm:gap-3 sm:px-5">
          <Link href={home} aria-label={`Back to ${name} home`} className="btn btn-primary px-2.5 sm:px-3"><Home size={16} aria-hidden /> Home</Link>
          <Link href={home} tabIndex={-1} aria-hidden className="hidden size-10 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold text-white sm:grid">{initials(name)}</Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold tracking-tight">{name}</h1>
            <p className="text-xs text-ink-3">AI receptionist</p>
          </div>
          {phone && <a href={telHref(phone)} aria-label={`Call ${phone}`} className="btn btn-secondary btn-icon hidden sm:inline-flex lg:hidden"><Phone size={15} aria-hidden /></a>}
          <Link href="/dashboard" aria-label="Go to dashboard" className="btn btn-secondary px-2.5 sm:px-3"><LayoutDashboard size={16} aria-hidden /><span className="hidden sm:inline">Dashboard</span></Link>
          <button type="button" onClick={newChat} disabled={sending || loading} aria-label="Start a new conversation" className="btn btn-ghost hidden sm:inline-flex"><RotateCcw size={15} aria-hidden /> New chat</button>
          <ChatMenu home={home} phone={phone} email={email} onNew={newChat} busy={sending || loading} />
        </header>

        <div className="relative min-h-0 flex-1">
          <div ref={scroller} onScroll={(e) => { const el = e.currentTarget; setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 160); }} className="h-full overflow-y-auto px-4 py-6 sm:px-6">
            {loading ? (
              <div role="status" aria-label="Loading conversation" className="space-y-3"><div className="skeleton h-16 w-3/4" /><div className="skeleton ml-auto h-10 w-1/2" /><div className="skeleton h-14 w-2/3" /></div>
            ) : (
              <div role="log" aria-live="polite" aria-label="Conversation" className="space-y-2.5">
                <Bubble role="assistant" content={welcome} />
                {messages.map((m, i) => {
                  const turn = i > 0 && messages[i - 1]!.role !== m.role;
                  const unsent = failed?.id === m.id;
                  return (
                    <div key={m.id} className={`space-y-2.5 ${turn ? "pt-2.5" : ""}`}>
                      {m.receipts?.map((r) => <ReceiptCard key={r.reference + r.status} receipt={r} />)}
                      <Bubble role={m.role} content={m.content} time={messages[i + 1]?.role !== m.role ? m.createdAt : undefined} note={unsent ? "Not answered yet" : undefined} />
                    </div>
                  );
                })}
                {sending && (
                  <div role="status" aria-label="The receptionist is typing" className="flex w-fit gap-1 rounded-lg rounded-bl-sm bg-sunken px-4 py-3.5">
                    {[0, 150, 300].map((d) => <span key={d} aria-hidden style={{ animationDelay: `${d}ms` }} className="size-1.5 animate-pulse rounded-full bg-ink-3 motion-reduce:animate-none" />)}
                  </div>
                )}
              </div>
            )}
            {idle && !messages.length && suggestions.length > 0 && <Choices label="Suggested messages" items={suggestions} onPick={send} />}
            {idle && last?.times && <Times items={last.times} onPick={(t) => send(`${t} works for me, please.`)} />}
            {error && (
              <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
                <span className="flex-1">{error}{phone && <> You can also call <a className="font-medium underline" href={telHref(phone)}>{phone}</a>.</>}</span>
                {failed && <button className="font-medium whitespace-nowrap underline" onClick={() => deliver(failed.id, failed.text)}>Try again</button>}
              </div>
            )}
          </div>
          {away && <button onClick={toBottom} aria-label="Jump to latest message" className="absolute bottom-3 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full border border-line-strong bg-white shadow-float"><ArrowDown size={16} aria-hidden /></button>}
        </div>

        <form method="post" className="border-t border-line px-4 pt-3 pb-4 sm:px-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="flex items-end gap-2 rounded-[10px] border border-line-strong bg-white p-1.5 focus-within:border-brand focus-within:ring-3 focus-within:ring-brand-soft">
            <textarea ref={input} value={draft} rows={1} maxLength={MAX} autoFocus onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
              placeholder="Type your message" aria-label="Message" className="field-sizing-content max-h-36 min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-base outline-none placeholder:text-ink-3 sm:text-[15px]" />
            <button type="submit" disabled={!draft.trim() || sending || loading} aria-label="Send message" className="btn btn-primary size-10 px-0"><SendHorizontal size={17} aria-hidden /></button>
          </div>
          <p className="mt-2 text-xs text-ink-3">You are chatting with an AI assistant. Please do not share payment details.{draft.length > MAX - 200 && ` ${MAX - draft.length} characters left.`}</p>
        </form>
      </main>
      {aside}
      {confirming && <ConfirmDialog title="Start a new chat?" body="This conversation will be cleared from your screen. Enquiries and appointments you have already made are kept." confirm="Start new chat" onConfirm={restart} onClose={() => setConfirming(false)} />}
    </div>
  );
}

interface MenuProps { home: string; phone: string | null; email: string | null; onNew: () => void; busy: boolean }
function ChatMenu({ home, phone, email, onNew, busy }: MenuProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const row = "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm hover:bg-sunken disabled:opacity-50";
  return (
    <div ref={box} className="relative">
      <button ref={trigger} type="button" aria-label="Menu" aria-expanded={open} aria-controls="chat-menu" onClick={() => setOpen(!open)} className="btn btn-secondary btn-icon"><Menu size={17} aria-hidden /></button>
      {open && (
        <nav id="chat-menu" aria-label="Chat menu" className="absolute top-full right-0 z-30 mt-2 w-56 rounded-[10px] border border-line bg-white p-1.5 shadow-float">
          <Link className={row} href={home}><Home size={16} aria-hidden /> Home</Link>
          <Link className={row} href="/dashboard"><LayoutDashboard size={16} aria-hidden /> Dashboard</Link>
          <Link className={row} href={`${home}#services`}><Wrench size={16} aria-hidden /> Services and prices</Link>
          <Link className={row} href={`${home}#hours`}><Clock size={16} aria-hidden /> Opening hours</Link>
          <div className="my-1.5 border-t border-line" />
          {phone && <a className={row} href={telHref(phone)}><Phone size={16} aria-hidden /> Call {phone}</a>}
          {email && <a className={row} href={`mailto:${email}`}><Mail size={16} aria-hidden /> Email us</a>}
          <button className={row} disabled={busy} onClick={() => { setOpen(false); onNew(); }}><RotateCcw size={16} aria-hidden /> Start a new chat</button>
        </nav>
      )}
    </div>
  );
}

function Bubble({ role, content, time, note }: { role: "user" | "assistant"; content: string; time?: string; note?: string }) {
  const mine = role === "user";
  return (
    <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <div className={`max-w-[85%] rounded-lg px-4 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%] ${mine ? "rounded-br-sm bg-brand text-white" : "rounded-bl-sm bg-sunken"}`}>
        <span className="sr-only">{mine ? "You: " : "Receptionist: "}</span>{content}
      </div>
      {(time || note) && <span className="mt-1 px-1 text-xs text-ink-3">{note ?? new Date(time!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>}
    </div>
  );
}

const CHOICE = "rounded-md border border-brand/40 bg-white px-3 py-2 text-left text-sm font-medium text-brand-dark hover:border-brand hover:bg-brand-soft";

function Choices({ label, items, onPick }: { label: string; items: string[]; onPick: (t: string) => void }) {
  return <div role="group" aria-label={label} className="mt-4 flex flex-wrap gap-2">{items.map((t) => <button key={t} onClick={() => onPick(t)} className={CHOICE}>{t}</button>)}</div>;
}

/** Labels look like "Monday 30 November 2026 at 8:00 AM (GMT+11)"; grouped here by day. */
function Times({ items, onPick }: { items: string[]; onPick: (t: string) => void }) {
  const days = new Map<string, string[]>();
  for (const t of items) {
    const day = t.split(" at ")[0]!;
    days.set(day, [...(days.get(day) ?? []), t]);
  }
  return (
    <div className="mt-4 space-y-3">
      {[...days].map(([day, list]) => (
        <div key={day} role="group" aria-label={day}>
          <p className="mb-2 text-sm font-medium">{day}</p>
          <div className="flex flex-wrap gap-2">
            {list.map((t) => <button key={t} aria-label={t} onClick={() => onPick(t)} className={`${CHOICE} tabular-nums`}>{t.split(" at ")[1]?.split(" (")[0] ?? t}</button>)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Rendered from database results only, so it is trustworthy regardless of the wording around it. */
function ReceiptCard({ receipt }: { receipt: Receipt }) {
  const Icon = receipt.type === "lead" ? CheckCircle2 : CalendarCheck;
  return (
    <div className="flex max-w-md items-start gap-3 rounded-lg border border-brand/30 bg-brand-soft p-4 text-sm">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-white"><Icon size={17} /></span>
      <div>
        <p className="font-semibold">{receipt.status}</p>
        {receipt.detail && <p className="mt-0.5">{receipt.detail}</p>}
        <p className="mt-1 text-ink-2">Reference <span className="font-medium tabular-nums">{receipt.reference}</span></p>
      </div>
    </div>
  );
}
