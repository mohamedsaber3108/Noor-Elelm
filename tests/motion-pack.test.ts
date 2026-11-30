import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-03 (matrix F03): motion pack in CSS from the motion tokens, all off under reduced motion.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/motion.css");
const tokens = read("app/styles/motion-tokens.css");
const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
const reduceStart = noComments.indexOf("@media (prefers-reduced-motion: reduce)");
const main = noComments.slice(0, reduceStart);
const reduce = noComments.slice(reduceStart);

describe("motion pack wiring", () => {
  it("the layout loads the tokens, then the site styles, then the motion pack", () => {
    const layout = read("app/layout.tsx");
    const a = layout.indexOf("./styles/motion-tokens.css"), b = layout.indexOf("./globals.css"), c = layout.indexOf("./styles/motion.css");
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
  });
});

describe("motion pack values", () => {
  it("takes every duration and curve from the tokens: no literal times or curves outside the 0ms first card", () => {
    expect(main).toContain("var(--usam-motion-duration-page-fade)");
    expect(main).toContain("var(--usam-motion-duration-page-fade-admin)");
    expect(main).toContain("var(--usam-motion-duration-hover)");
    expect(main).toContain("var(--usam-motion-duration-stagger)");
    expect(main).toContain("var(--usam-motion-easing-standard)");
    expect(main.replace(/animation-delay: 0ms/g, "")).not.toMatch(/\d(ms|s)\b/);
    expect(main).not.toMatch(/cubic-bezier|ease-in|ease-out|linear/);
  });
  it("only fades and rises (vertical), so RTL and LTR look the same, and nothing loops", () => {
    const frames = [...noComments.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?\})\s*\}/g)].map((m) => m[1]);
    expect(frames.length).toBe(2);
    for (const f of frames) {
      expect(f).not.toMatch(/translateX|translate\(|rotate|scale|skew/);
      for (const prop of f.match(/[a-z-]+(?=\s*:)/g) ?? []) expect(["opacity", "transform"]).toContain(prop);
    }
    expect(noComments).not.toMatch(/infinite|alternate/);
  });
});

describe("hover still works after the entry", () => {
  it("uses fill mode backwards only, so the entry never holds a transform over the hover lift", () => {
    const fills = [...main.matchAll(/animation:[^;]*;/g)].map((m) => m[0]);
    expect(fills.length).toBeGreaterThan(0);
    for (const f of fills) { expect(f, f).toMatch(/\bbackwards;$/); expect(f, f).not.toMatch(/\b(both|forwards);$/); }
    expect(main).not.toMatch(/animation-fill-mode/);
  });
});

describe("reduced motion", () => {
  it("switches off every animation and transition the pack adds", () => {
    expect(reduceStart).toBeGreaterThan(0);
    const animated = [...new Set([...main.matchAll(/([^{}]+)\{[^}]*animation:/g)].map((m) => m[1].trim()))];
    expect(animated.length).toBeGreaterThan(0);
    for (const sel of animated) expect(reduce, sel).toContain(sel.split(",")[0].trim());
    expect(reduce).toContain("animation: none");
    expect(reduce).toContain("transition: none");
  });
  it("the tokens drop every duration to 0.01ms under reduced motion", () => {
    const r = tokens.slice(tokens.indexOf("prefers-reduced-motion"));
    const names = [...tokens.slice(0, tokens.indexOf("@media")).matchAll(/(--usam-motion-duration-[\w-]+):/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThanOrEqual(8);
    for (const n of names) expect(r, n).toMatch(new RegExp(n + ":\\s*0\\.01ms"));
  });
  it("the site styles still stop all motion under reduced motion", () => {
    expect(read("app/globals.css")).toMatch(/prefers-reduced-motion:reduce\)\{\*,\*:before,\*:after\{[^}]*animation:none!important/);
  });
});
