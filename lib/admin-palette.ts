import type { NavItem } from "@/lib/admin-shell";

/**
 * Admin quick jump (NOOR-ADM-06, matrix A15): Ctrl+K or Cmd+K opens a short list of the admin sections this role may use.
 * Plain TypeScript so tests can import it. No library. The list is always visibleNav(role), never more.
 */

/** Arabic-friendly match key: no diacritics or tatweel, one alef, ta marbuta as ha, alef maqsura as ya, lower case. */
export function foldArabic(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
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

/** Ctrl+K or Cmd+K by key position, so it also works on an Arabic keyboard layout, where that key types a different letter. */
export function isPaletteShortcut(e: { code?: string; key?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
  return e.code === "KeyK" || e.key === "k" || e.key === "K";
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
  label: "انتقل إلى قسم في الإدارة",
  placeholder: "اكتب اسم القسم…",
  empty: "لا يوجد قسم بهذا الاسم.",
  close: "إغلاق",
} as const;
