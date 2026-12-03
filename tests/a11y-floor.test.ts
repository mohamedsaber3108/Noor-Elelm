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
  it("slice 2: no text under 12px is left in the site styles, except the logo wordmark captions", () => {
    const sheets = ["app/globals.css", ...["a11y", "actions", "admin-palette", "dialog", "focus", "home-intro", "motion", "pattern", "tilawa", "tokens", "fonts"].map((n) => "app/styles/" + n + ".css")];
    const LOGO = [".brand-sub", ".info-brand small"]; // part of a logo mark, drawn as designed
    const raised = css.slice(css.indexOf(".strip-note,"), css.indexOf("{", css.indexOf(".strip-note,")));
    const small: string[] = [];
    for (const f of sheets) {
      const text = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const sel = m[1].trim();
        for (const d of m[2].split(";")) {
          const fs = /^\s*font-size\s*:\s*(\d+(?:\.\d+)?)px/.exec(d) ?? /^\s*font\s*:\s*[\w.]+\s+(\d+(?:\.\d+)?)px/.exec(d);
          if (fs && Number(fs[1]) < 12 && f !== "app/styles/a11y.css") small.push(sel);
        }
      }
    }
    expect(small.length).toBeGreaterThan(0); // the scan really finds the old sizes
    for (const sel of small) {
      const covered = LOGO.some((l) => sel.endsWith(l)) || sel.split(",").every((one) => raised.includes(one.trim()) || css.includes(one.trim() + " {") || css.includes(one.trim() + ","));
      expect(covered, sel + " is under 12px and not raised").toBe(true);
    }
    expect(css).toMatch(/\.poster-bottom small \{\s*font-size: 12px;/);
  });
  it("footer links keep a 24px target", () => {
    expect(css).toMatch(/\.footer-top a:not\(\.brand\) \{\s*min-block-size: 24px;/);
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
