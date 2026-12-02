import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-02 slice 2 (PR 48 UX note): keyboard focus ring at 3:1 or more on what it sits on, both themes, plus forced colours.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/focus.css").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = read("app/globals.css");
const pairs = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;}]+)/g)].map((m) => [m[1], m[2].trim()]));
const light = pairs(/:root\{([^}]*)\}/.exec(globals)![1]);
const dark = { ...light, ...pairs(/:root\[data-theme=dark\]\{([^}]*)\}/.exec(globals)![1]) };
const lum = (h: string) => {
  const x = h.length === 4 ? h.slice(1).split("").map((c) => c + c).join("") : h.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const NON_TEXT = 3; // WCAG 1.4.11 non-text contrast
const DARK_PANELS = [".game-teaser", ".footer", ".world-hero-detail", ".quran-focus", ".game-aside", ".featured", ".chapter-hero", ".visual-sample"];
const mine = pairs(/:root \{([^}]*)\}/.exec(css)![1]);
const token = (theme: Record<string, string>, ref: string) => theme[/^var\(--([\w-]+)\)$/.exec(ref)![1]];

describe("focus ring", () => {
  it("is loaded after the site styles, so it replaces the old gold ring", () => {
    const l = read("app/layout.tsx");
    expect(l.indexOf("./styles/focus.css")).toBeGreaterThan(l.indexOf("./globals.css"));
    expect(globals).toContain(":focus-visible{outline:3px solid var(--gold);outline-offset:3px}");
    expect(css).toMatch(/(^|\n):focus-visible \{\s*outline: 3px solid var\(--usam-focus\);/);
  });
  it("the old gold ring really was too faint on the cream page (why this PR exists)", () => {
    expect(ratio(light.gold, light.bg)).toBeLessThan(NON_TEXT);
  });
  for (const [name, theme] of [["light", light], ["dark", dark]] as const) {
    it(name + " theme: the green ring is 3:1 or more on every page surface", () => {
      const ring = token(theme, mine["usam-focus"]);
      for (const s of ["bg", "surface", "surface-2", "cream"]) expect(ratio(ring, theme[s]), s).toBeGreaterThanOrEqual(NON_TEXT);
    });
  }
  /** Every colour in the background of one globals.css rule; var(--forest) resolves to the theme deep green. */
  const panelColours = (sel: string, theme: Record<string, string>) => {
    const block = new RegExp(sel.replace(".", "\\.") + "\\{([^}]*)\\}").exec(globals)?.[1] ?? "";
    const bg = /background:([^;]+)/.exec(block)?.[1] ?? "";
    return [...bg.matchAll(/#[0-9a-f]{3,6}\b/gi)].map((m) => m[0]).concat(/var\(--forest\)/.test(bg) ? [theme.deep] : []);
  };
  // The path cards, kids banner and review warning follow the theme since F02 rest: tests/page-backgrounds.test.ts checks the page ring on them.
  const FIXED_LIGHT = [".hero-panel", ".feature-visual", ".info-design", ".info-poster"];
  for (const [name, theme] of [["light", light], ["dark", dark]] as const) {
    it(name + " theme: inside each dark green panel the gold ring is 3:1 or more against every colour of that panel", () => {
      const ring = token(theme, mine["usam-focus-on-dark"]);
      for (const sel of DARK_PANELS) {
        expect(css, sel).toContain(sel);
        const colours = panelColours(sel, theme);
        expect(colours.length, sel).toBeGreaterThan(0);
        for (const c of colours) expect(ratio(ring, c), sel + " " + c).toBeGreaterThanOrEqual(NON_TEXT);
      }
    });
    it(name + " theme: inside each card that stays light, the deep green ring is 3:1 or more (PR 49 review)", () => {
      const ring = token(theme, mine["usam-focus-on-fixed-light"]);
      for (const sel of FIXED_LIGHT) {
        expect(css, sel).toContain(sel);
        const colours = panelColours(sel, theme);
        expect(colours.length, sel).toBeGreaterThan(0);
        for (const c of colours) expect(ratio(ring, c), sel + " " + c).toBeGreaterThanOrEqual(NON_TEXT);
      }
    });
  }
  it("the dark-theme green ring would have failed on the cream verse card, which is why that card has its own rule", () => {
    expect(ratio(dark.green, panelColours(".hero-panel", dark)[0])).toBeLessThan(NON_TEXT);
  });
  it("the panel rule outranks the page rule", () => {
    expect(css).toMatch(/:is\([^)]*\) :focus-visible \{\s*outline-color: var\(--usam-focus-on-dark\);/);
  });
  it("forced colours: the ring uses Highlight, and buttons get an outline on hover", () => {
    const fc = css.slice(css.indexOf("@media (forced-colors: active)"));
    expect(fc).toContain("outline-color: Highlight;");
    expect(fc).toMatch(/:is\(\.header-cta, \.btn-primary, \.btn-outline, \.btn-light\):hover:not\(:focus-visible\) \{\s*outline: 2px solid ButtonText;/);
    expect(fc).toContain(".info-poster) :focus-visible {");
  });
  it("uses only brand tokens and system colours", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
  });
});
