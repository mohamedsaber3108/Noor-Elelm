import type { NavItem } from "@/lib/admin-shell";

/**
 * Admin quick jump (NOOR-ADM-06, matrix A15): Ctrl+K or Cmd+K opens a short list of the admin sections this role may use.
 * Plain TypeScript so tests can import it. No library. The list is always visibleNav(role), never more.
 */

/** Arabic-friendly match key: no diacritics or tatweel, one alef, hamza on waw and ya folded, ta marbuta as ha, alef maqsura as ya, lower case. */
export function foldArabic(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
    .replace(/\u0624/g, "\u0648")
    .replace(/\u0626/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u0649/g, "\u064A")
    .toLowerCase()
    .trim();
}

/** Items whose label or path holds every typed word, in nav order. An empty query lists them all. */
export function filterNav(items: readonly NavItem[], query: string): NavItem[] {
  const words = foldArabic(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items.filter((i) => {
    const hay = foldArabic(i.label) + " " + i.href.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/**
 * Ctrl+K or Cmd+K. The typed letter decides first: on any Latin layout only the letter k opens it (so Ctrl+V on Dvorak,
 * which sits on the same key, still pastes). Only when the key types a non-Latin letter, as on an Arabic layout, does the
 * key position (KeyK) decide.
 */
export function isPaletteShortcut(e: { code?: string; key?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean }): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
  // While an input method is composing, browsers send the key "Process": never open then (PR 46 UX note).
  if (e.isComposing || e.key === "Process") return false;
  const key = e.key ?? "";
  if (/^[a-z]$/i.test(key)) return key.toLowerCase() === "k";
  return e.code === "KeyK";
}

export type PaletteAction = { kind: "move"; index: number } | { kind: "go"; index: number } | null;

/** What a key in the search box does. Enter while an input method is still composing does nothing. Esc is handled by the dialog itself. */
export function paletteKeyAction(e: { key: string; isComposing?: boolean }, current: number, count: number): PaletteAction {
  if (e.isComposing) return null;
  if (e.key === "ArrowDown") return { kind: "move", index: moveIndex(current, 1, count) };
  if (e.key === "ArrowUp") return { kind: "move", index: moveIndex(current, -1, count) };
  if (e.key === "Enter" && current >= 0 && current < count) return { kind: "go", index: current };
  return null;
}

/** Next active row for the arrow keys, wrapping at both ends. -1 when there are no rows. */
export function moveIndex(current: number, delta: number, count: number): number {
  if (count <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : count - 1;
  return (((current + delta) % count) + count) % count;
}

export const PALETTE_TEXT = {
  open: "انتقال سريع",
  hint: "Ctrl+K",
  hintMac: "⌘K",
  label: "انتقل إلى قسم في الإدارة",
  placeholder: "اكتب اسم القسم…",
  empty: "لا يوجد قسم بهذا الاسم.",
  close: "إغلاق",
} as const;

/** The shortcut name to show: the Command key on Apple devices, Ctrl elsewhere. */
export const shortcutHint = (platform: string | undefined): string => (/Mac|iPhone|iPad|iPod/.test(platform ?? "") ? PALETTE_TEXT.hintMac : PALETTE_TEXT.hint);

/** A click on the backdrop closes the dialog only when the press also started on the backdrop, so a text drag that ends outside the box does not close it. */
export const closesOnBackdrop = (downOnBackdrop: boolean, clickOnBackdrop: boolean): boolean => downOnBackdrop && clickOnBackdrop;
