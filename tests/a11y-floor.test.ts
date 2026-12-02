import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-09 (matrix F10, O19-13c): the accessibility floor stays wired. The browser checks are e2e/a11y.spec.ts.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/a11y.css").replace(/\/\*[\s\S]*?\*\//g, "");

describe("accessibility floor", () => {
  it("is loaded right after globals.css, so it wins over the older sizes", () => {
    const l = read("app/layout.tsx");
    const g = l.indexOf("import \x22./globals.css\x22;");
    expect(g).toBeGreaterThan(-1);
    expect(l.indexOf("import \x22./styles/a11y.css\x22;")).toBe(g + "import \x22./globals.css\x22;\n".length);
  });
  it("raises the small reading-page text to 12px", () => {
    expect(css).toMatch(/\.surah-tile small,\s*\.draft-badge \{\s*font-size: 12px;/);
  });
  it("gives checkboxes and radios a 24px target and every native control a 24px minimum", () => {
    expect(css).toMatch(/input\[type=checkbox\],\s*input\[type=radio\] \{[^}]*inline-size: 24px;[^}]*block-size: 24px;/);
    expect(css).toMatch(/button,\s*select,[^{]*\{\s*min-block-size: 24px;/);
  });
  it("changes sizes only: no new colour value, no motion, logical sides", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(css).not.toMatch(/animation|transition/);
    expect(css).not.toMatch(/\b(margin|padding)-(left|right)\b/);
  });
  it("digit rule (Q16 default): no typed price is left on /pricing", () => {
    const e = read("components/experience.tsx");
    // O19-10d replaced the typed price with a settings line that refuses digits; no price, in either digit form.
    expect(e).not.toMatch(/[0-9\u0660-\u0669]\s*(<\/bdi>)?\s*جنيه/);
  });
  it("the e2e spec covers reading and main pages at 320px and 640px (200% zoom)", () => {
    const s = read("e2e/a11y.spec.ts");
    expect(s).toContain("for (const width of [320, 640])");
    for (const p of ["/quran", "/archive", "/library", "/login", "/pricing"]) expect(s).toContain(JSON.stringify(p));
  });
});
