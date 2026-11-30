import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { closesOnBackdrop, filterNav, foldArabic, isPaletteShortcut, moveIndex, paletteKeyAction, PALETTE_TEXT, shortcutHint } from "@/lib/admin-palette";
import { ADMIN_NAV, visibleNav } from "@/lib/admin-shell";

// NOOR-ADM-06 (matrix A15): Ctrl+K / Cmd+K quick jump to admin sections. Small keyboard list, no library.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

describe("filter", () => {
  it("an empty query lists every item the role may use, in nav order", () => {
    expect(filterNav(visibleNav("admin"), "")).toEqual(visibleNav("admin"));
    expect(filterNav(visibleNav("admin"), "   ").length).toBe(ADMIN_NAV.length);
  });
  it("matches Arabic labels without caring about hamza forms, ta marbuta, diacritics or tatweel", () => {
    const hrefs = (q: string) => filterNav(ADMIN_NAV, q).map((i) => i.href);
    expect(hrefs("الاسئلة")).toEqual(["/admin/questions"]); // typed without hamza
    expect(hrefs("بنك")).toEqual(["/admin/questions"]);
    expect(hrefs("الإعدادات")).toEqual(["/admin/settings"]);
    expect(hrefs("التدقيـــق")).toEqual(["/admin/audit"]); // tatweel
    expect(hrefs("لوحه")).toEqual(["/admin/editorial"]); // ha for ta marbuta
    expect(hrefs("المُستخدمون")).toEqual(["/admin/users"]); // with a damma
    expect(foldArabic("أإآٱ")).toBe("اااا");
    expect(foldArabic("مؤشرات مسائل")).toBe("موشرات مسايل"); // hamza on waw and ya
    expect(filterNav(ADMIN_NAV, "موشرات").map((i) => i.href)).toEqual(["/admin/kpis"]);
  });
  it("matches the path too, and every typed word must match", () => {
    expect(filterNav(ADMIN_NAV, "kpis").map((i) => i.href)).toEqual(["/admin/kpis"]);
    expect(filterNav(ADMIN_NAV, "سجل التدقيق").map((i) => i.href)).toEqual(["/admin/audit"]);
    expect(filterNav(ADMIN_NAV, "سجل الأسئلة")).toEqual([]);
  });
  it("never shows a section the role may not use", () => {
    const reviewer = filterNav(visibleNav("reviewer"), "");
    expect(reviewer.map((i) => i.href)).not.toContain("/admin/users");
    expect(filterNav(visibleNav("reviewer"), "المستخدمون")).toEqual([]);
    expect(filterNav(visibleNav("learner"), "")).toEqual([]);
  });
});

describe("keys", () => {
  it("opens on Ctrl+K and Cmd+K by key position, also on an Arabic layout", () => {
    expect(isPaletteShortcut({ code: "KeyK", key: "k", ctrlKey: true })).toBe(true);
    expect(isPaletteShortcut({ code: "KeyK", key: "k", metaKey: true })).toBe(true);
    expect(isPaletteShortcut({ code: "KeyK", key: "ن", ctrlKey: true })).toBe(true);
    expect(isPaletteShortcut({ code: "KeyK", key: "k" })).toBe(false);
    expect(isPaletteShortcut({ code: "KeyK", key: "K", ctrlKey: true, shiftKey: true })).toBe(false);
    expect(isPaletteShortcut({ code: "KeyK", key: "k", ctrlKey: true, altKey: true })).toBe(false);
    expect(isPaletteShortcut({ code: "KeyJ", key: "j", ctrlKey: true })).toBe(false);
  });
  it("on a Latin layout only the letter k opens it, so Ctrl+V on Dvorak (same key) still pastes (PR 46 review)", () => {
    expect(isPaletteShortcut({ code: "KeyK", key: "v", ctrlKey: true })).toBe(false); // Dvorak
    expect(isPaletteShortcut({ code: "KeyV", key: "k", ctrlKey: true })).toBe(true); // k typed from another key position
    expect(isPaletteShortcut({ code: "KeyK", key: "ن", metaKey: true })).toBe(true); // Arabic layout: position decides
    expect(isPaletteShortcut({ code: "KeyV", key: "ر", ctrlKey: true })).toBe(false);
  });
  it("arrows wrap at both ends and do nothing on an empty list", () => {
    expect(moveIndex(0, 1, 3)).toBe(1);
    expect(moveIndex(2, 1, 3)).toBe(0);
    expect(moveIndex(0, -1, 3)).toBe(2);
    expect(moveIndex(-1, 1, 3)).toBe(0);
    expect(moveIndex(-1, -1, 3)).toBe(2);
    expect(moveIndex(0, 1, 0)).toBe(-1);
  });
  it("in the search box: arrows move, Enter opens the active row, other keys and IME composition do nothing", () => {
    expect(paletteKeyAction({ key: "ArrowDown" }, 0, 3)).toEqual({ kind: "move", index: 1 });
    expect(paletteKeyAction({ key: "ArrowUp" }, 0, 3)).toEqual({ kind: "move", index: 2 });
    expect(paletteKeyAction({ key: "Enter" }, 1, 3)).toEqual({ kind: "go", index: 1 });
    expect(paletteKeyAction({ key: "Enter" }, -1, 0)).toBeNull();
    expect(paletteKeyAction({ key: "Enter", isComposing: true }, 1, 3)).toBeNull();
    expect(paletteKeyAction({ key: "a" }, 1, 3)).toBeNull();
    expect(paletteKeyAction({ key: "Escape" }, 1, 3)).toBeNull(); // the native dialog closes on Esc and returns focus
  });
  it("never opens while an input method is composing (key Process) (PR 46 UX)", () => {
    expect(isPaletteShortcut({ code: "KeyK", key: "Process", ctrlKey: true })).toBe(false);
    expect(isPaletteShortcut({ code: "KeyK", key: "k", ctrlKey: true, isComposing: true })).toBe(false);
    expect(isPaletteShortcut({ code: "KeyK", key: "ن", ctrlKey: true, isComposing: false })).toBe(true);
  });
  it("a backdrop click closes only when the press also started on the backdrop (PR 46 UX)", () => {
    expect(closesOnBackdrop(true, true)).toBe(true);
    expect(closesOnBackdrop(false, true)).toBe(false); // text drag from the box ending outside it
    expect(closesOnBackdrop(true, false)).toBe(false);
  });
  it("shows the Command key on Apple devices and Ctrl elsewhere", () => {
    expect(shortcutHint("MacIntel")).toBe("⌘K");
    expect(shortcutHint("iPhone")).toBe("⌘K");
    expect(shortcutHint("Win32")).toBe("Ctrl+K");
    expect(shortcutHint(undefined)).toBe("Ctrl+K");
  });
});

describe("component and wiring (source checks, no render runner)", () => {
  const c = read("components/admin-palette.tsx");
  const shell = read("components/admin-shell.tsx");
  it("AdminShell shows it only when the role has nav items, and gives it exactly those items", () => {
    expect(shell).toContain("{items.length > 0 && <AdminPalette items={items} />}");
    expect(shell).toContain("import { AdminPalette } from \"@/components/admin-palette\";");
  });
  it("is a native modal dialog with a labelled combobox and listbox, and Enter, arrows and Esc work", () => {
    expect(c).toContain("d.showModal()");
    expect(c).toMatch(/<dialog ref=\{dialog\} className="admin-palette" aria-label=\{T\.label\}/);
    for (const a of ["role=\"combobox\"", "role=\"listbox\"", "role=\"option\"", "aria-activedescendant=", "aria-controls={listId}", "aria-selected={n === current}", "aria-keyshortcuts=\"Control+K Meta+K\"", "aria-haspopup=\"dialog\""]) expect(c, a).toContain(a);
    expect(c).toContain("paletteKeyAction({ key: e.key, isComposing: e.nativeEvent.isComposing }, current, rows.length)");
    expect(c).toContain("type=\"text\" dir=\"auto\"");
    expect(c).toContain("if (e.button !== 0) return;");
    expect(c).toContain("aria-expanded={rows.length > 0}");
    expect(c).not.toContain("aria-expanded=\"true\"");
    expect(c).toContain("closesOnBackdrop(downOnBackdrop.current, e.target === dialog.current)");
    expect(c).toContain("scrollIntoView({ block: \"nearest\" })");
    expect(c).toContain("isPaletteShortcut(e)");
    expect(c).toContain("window.removeEventListener(\"keydown\", onKey)");
  });
  it("uses no library and only internal links", () => {
    const imports = [...c.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(imports.every((m) => m === "react" || m.startsWith("@/"))).toBe(true);
    expect(c).toContain("window.location.assign(href)");
  });
  it("every visible text is Arabic, apart from the shortcut name in a kbd", () => {
    for (const [k, v] of Object.entries(PALETTE_TEXT)) {
      if (k === "hint" || k === "hintMac") continue;
      expect(v, k).toMatch(/[\u0600-\u06FF]/);
      expect(v, k).not.toMatch(/[A-Za-z]/);
    }
    expect(c).toContain("<kbd dir=\"ltr\">{hint}</kbd>");
  });
  it("the dialog opens with the 200ms dialog token and does not move under reduced motion", () => {
    const css = read("app/styles/admin-palette.css");
    expect(css).toContain("var(--usam-motion-duration-dialog)");
    expect(css).toContain("var(--usam-motion-dialog-scale-from)");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.admin-palette\[open\] \{ animation: none; \}/);
    expect(read("app/layout.tsx")).toContain("import \"./styles/admin-palette.css\";");
  });
});
