import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Source check (no browser runner here): no button, link, hint or aria-label may join Arabic and English with " / ".
// A screen reader would read the English with the Arabic voice. Use the <B> component (two spans with lang) instead.
const src = readFileSync(new URL("../components/reset-pages.tsx", import.meta.url), "utf8");

describe("reset pages: bilingual labels", () => {
  it("has no slash-joined text in string literals or JSX text", () => {
    const hits = src.split("\n").filter(l => /[\u0600-\u06FF][^<>{}'"`]* \/ [A-Za-z]/.test(l));
    expect(hits).toEqual([]);
  });
  it("has no ' / ' inside any aria-label", () => {
    const labels = [...src.matchAll(/aria-label=(?:"([^"]*)"|\{([^}]*)\})/g)].map(m => m[1] ?? m[2]);
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) expect(l).not.toContain(" / ");
  });
});

// N-25a (Q25 default): only Arabic has content, so only Arabic can be chosen; the page always stays lang=ar dir=rtl.
describe("N-25a: language switch and Arabic letter spacing", () => {
  const exp = readFileSync(new URL("../components/experience.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  it("disables every language except Arabic and labels them Arabic only for now", () => {
    expect(exp).toContain("disabled={code!=='ar'}");
    expect(exp).toContain("(متاح بالعربية فقط حاليًا)");
    expect(exp).not.toContain("Arabic only for now");
    expect(exp).toContain('aria-label="اللغة: العربية فقط حاليًا"');
  });
  it("never restores a saved non-Arabic choice and shows no translation bar", () => {
    expect(exp).not.toMatch(/localStorage\.getItem\('nai-locale'\)/);
    expect(exp).toContain("localStorage.removeItem('nai-locale')");
    expect(css).not.toContain("translation-note");
    expect(exp).not.toContain("translation-note");
  });
  it("keeps lang=ar and dir=rtl on the page", () => {
    // The html tag may carry more attributes (suppressHydrationWarning for the night-theme head script, PR 50); lang and dir stay first.
    expect(layout).toMatch(/<html lang="ar" dir="rtl"[ >]/);
    expect(layout).not.toMatch(/<html[^>]*\blang="(?!ar")/);
  });
  it("has no negative letter-spacing (it breaks Arabic letter joining)", () => {
    expect(exp).not.toMatch(/letterSpacing:\s*['"]?-/);
    expect(css).not.toMatch(/letter-spacing:\s*-/);
  });
});
