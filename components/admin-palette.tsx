"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { NavItem } from "@/lib/admin-shell";
import { filterNav, isPaletteShortcut, moveIndex, PALETTE_TEXT as T } from "@/lib/admin-palette";

/**
 * Admin quick jump (NOOR-ADM-06, matrix A15). A button in the admin frame and Ctrl+K or Cmd+K open a native modal dialog
 * (focus stays inside, Esc closes, focus goes back to where it was). Type to filter; arrows move; Enter opens the section.
 * It lists only the items AdminShell already shows this role. No library.
 */
export function AdminPalette({ items }: { items: readonly NavItem[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId(), optPrefix = useId();
  const rows = filterNav(items, query);
  const current = rows.length ? Math.min(active, rows.length - 1) : -1;

  const open = () => {
    const d = dialog.current;
    if (!d || d.open) return;
    setQuery(""); setActive(0);
    d.showModal();
    input.current?.focus();
  };
  const go = (href: string) => { dialog.current?.close(); window.location.assign(href); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (isPaletteShortcut(e)) { e.preventDefault(); open(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onInputKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(moveIndex(current, 1, rows.length)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(moveIndex(current, -1, rows.length)); }
    else if (e.key === "Enter" && current >= 0) { e.preventDefault(); go(rows[current].href); }
  };

  return <>
    <button type="button" className="admin-palette-open" onClick={open} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K">
      {T.open} <kbd dir="ltr">{T.hint}</kbd>
    </button>
    <dialog ref={dialog} className="admin-palette" aria-label={T.label} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <div className="admin-palette-box">
        <label className="admin-palette-label" htmlFor={listId + "-q"}>{T.label}</label>
        <input
          id={listId + "-q"} ref={input} type="search" dir="rtl" autoComplete="off" placeholder={T.placeholder}
          role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={current >= 0 ? optPrefix + "-" + current : undefined}
          value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onInputKey}
        />
        <ul id={listId} role="listbox" aria-label={T.label} className="admin-palette-list">
          {rows.map((r, n) => (
            <li key={r.href} id={optPrefix + "-" + n} role="option" aria-selected={n === current}
              className={n === current ? "is-active" : undefined}
              onMouseEnter={() => setActive(n)} onMouseDown={(e) => { e.preventDefault(); go(r.href); }}>
              {r.label}
            </li>
          ))}
        </ul>
        {rows.length === 0 && <p role="status" className="admin-palette-empty">{T.empty}</p>}
        <button type="button" className="admin-palette-close" onClick={() => dialog.current?.close()}>{T.close}</button>
      </div>
    </dialog>
  </>;
}
