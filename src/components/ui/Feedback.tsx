"use client";

import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type Tone = "success" | "error";
interface Toast { id: number; text: string; tone: Tone }
const Ctx = createContext<(text: string, tone?: Tone) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const seq = useRef(0);
  const drop = useCallback((id: number) => setList((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback((text: string, tone: Tone = "success") => {
    const id = ++seq.current;
    setList((l) => [...l.slice(-2), { id, text, tone }]);
    setTimeout(() => drop(id), tone === "error" ? 8000 : 4000);
  }, [drop]);
  // A popover re-shown on each toast stays above open modal dialogs.
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = layer.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (list.length) el.showPopover();
  }, [list]);
  return (
    <Ctx value={push}>
      {children}
      <div ref={layer} popover="manual" aria-live="polite" className="pointer-events-none fixed inset-auto top-4 left-1/2 m-0 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm space-y-2 overflow-visible bg-transparent p-0">
        {list.map((t) => (
          <div key={t.id} role={t.tone === "error" ? "alert" : undefined} className="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-float">
            {t.tone === "error" ? <AlertCircle size={17} aria-hidden className="mt-0.5 shrink-0 text-red-300" /> : <CheckCircle2 size={17} aria-hidden className="mt-0.5 shrink-0 text-emerald-300" />}
            <span className="flex-1">{t.text}</span>
            <button aria-label="Dismiss" onClick={() => drop(t.id)} className="text-white/70 hover:text-white"><X size={15} aria-hidden /></button>
          </div>
        ))}
      </div>
    </Ctx>
  );
}

interface ConfirmProps {
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}
export function ConfirmDialog({ title, body, confirm, danger, onConfirm, onClose }: ConfirmProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-[10px] p-6 shadow-float">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1.5 text-sm text-ink-2">{body}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-secondary" autoFocus onClick={() => ref.current?.close()}>Go back</button>
        <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={() => { ref.current?.close(); onConfirm(); }}>{confirm}</button>
      </div>
    </dialog>
  );
}
