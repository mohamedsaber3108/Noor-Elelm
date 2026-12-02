"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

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
  const [ask, setAsk] = useState<Ask | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const confirm = useCallback((a: Ask | string) => new Promise<boolean>((resolve) => {
    resolver.current?.(false); // a second ask while one is open answers the first one "no"
    resolver.current = resolve;
    setAsk(typeof a === 'string' ? { message: a } : a);
  }), []);
  const done = useCallback((ok: boolean) => { const r = resolver.current; resolver.current = null; setAsk(null); r?.(ok); }, []);
  return [confirm, ask ? <ConfirmDialog message={ask.message} confirmLabel={ask.confirmLabel} onDone={done} /> : null] as const;
}

function ConfirmDialog({ message, confirmLabel, onDone }: Ask & { onDone: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null), cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null, d = ref.current;
    if (d && !d.open && typeof d.showModal === 'function') d.showModal();
    cancel.current?.focus();
    return () => { if (d?.open) d.close(); back?.focus?.(); };
  }, []);
  return <dialog ref={ref} className="noor-dialog" dir="rtl" lang="ar" aria-labelledby="noor-confirm-title" aria-describedby="noor-confirm-message"
    onCancel={(e) => { e.preventDefault(); onDone(false); }}
    onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onDone(false); } }}>
    <h2 id="noor-confirm-title">{CONFIRM_TEXT.title}</h2>
    <p id="noor-confirm-message">{message}</p>
    <div className="noor-dialog-actions">
      <button ref={cancel} type="button" className="btn-outline" onClick={() => onDone(false)}>{CONFIRM_TEXT.cancel}</button>
      <button type="button" className="btn-primary" onClick={() => onDone(true)}>{confirmLabel ?? CONFIRM_TEXT.confirm}</button>
    </div>
  </dialog>;
}
