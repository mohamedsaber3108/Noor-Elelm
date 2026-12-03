"use client";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * NOOR-SHR-02 (matrix S02), first primitive: an Arabic, right-to-left confirm dialog on the native <dialog>
 * element, in place of window.confirm (whose buttons the browser labels in its own language and direction).
 * showModal() gives the focus trap and the inert page; Esc and the cancel button answer "no"; focus starts on
 * cancel, because these confirmations guard actions that cannot be taken back, and returns to the button that
 * asked. No colour of its own: it uses the theme variables (app/styles/dialog.css).
 */
export const CONFIRM_TEXT = { title: 'تأكيد الإجراء', cancel: 'إلغاء', confirm: 'تأكيد' };

type Ask = { message: string; confirmLabel?: string };

/** Returns confirm(message) -> Promise<boolean>, and the dialog element to render once in the page. */
export function useConfirm(): readonly [(ask: Ask | string) => Promise<boolean>, ReactNode] {
  const [ask, setAsk] = useState<(Ask & { n: number }) | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const confirm = useCallback((a: Ask | string) => new Promise<boolean>((resolve) => {
    resolver.current?.(false); // a second ask while one is open answers the first one "no"
    resolver.current = resolve;
    setAsk((cur) => ({ ...(typeof a === 'string' ? { message: a } : a), n: (cur?.n ?? 0) + 1 }));
  }), []);
  const done = useCallback((ok: boolean) => { const r = resolver.current; resolver.current = null; setAsk(null); r?.(ok); }, []);
  useEffect(() => () => { resolver.current?.(false); resolver.current = null; }, []); // the page goes away while asking: the answer is no
  return [confirm, ask ? <ConfirmDialog key={ask.n} message={ask.message} confirmLabel={ask.confirmLabel} onDone={done} /> : null] as const;
}

function ConfirmDialog({ message, confirmLabel, onDone }: Ask & { onDone: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null), cancel = useRef<HTMLButtonElement>(null), id = useId();
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null, d = ref.current;
    if (d && !d.open && typeof d.showModal === 'function') d.showModal();
    cancel.current?.focus();
    return () => {
      if (d?.open) d.close();
      // The asking button may be gone (its row was removed or the list reloaded): fall back to the page start, then the body, so focus never falls to nowhere.
      const target = back?.isConnected ? back : (document.getElementById('main-content') ?? document.body);
      target.focus?.();
    };
  }, []);
  return <dialog ref={ref} className="noor-dialog" role="alertdialog" dir="rtl" lang="ar" aria-labelledby={id + "-title"} aria-describedby={id + "-message"}
    onCancel={(e) => { e.preventDefault(); onDone(false); }}
    onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onDone(false); } }}>
    <h2 id={id + "-title"}>{CONFIRM_TEXT.title}</h2>
    <p id={id + "-message"}>{message}</p>
    <div className="noor-dialog-actions">
      <button ref={cancel} type="button" className="btn-outline" onClick={() => onDone(false)}>{CONFIRM_TEXT.cancel}</button>
      <button type="button" className="btn-primary" onClick={() => onDone(true)}>{confirmLabel ?? CONFIRM_TEXT.confirm}</button>
    </div>
  </dialog>;
}
