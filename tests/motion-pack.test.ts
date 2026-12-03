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
    expect(frames.length).toBe(3); // fade, rise, and the vertical drop of the drawer
    for (const f of frames) {
      expect(f).not.toMatch(/translateX|translate\(|rotate|scale|skew/);
      for (const prop of f.match(/[a-z-]+(?=\s*:)/g) ?? []) expect(["opacity", "transform"]).toContain(prop);
    }
    expect(noComments).not.toMatch(/infinite|alternate/);
  });
});

describe("confirm dialog entry (S02, F03 rest)", () => {
  it("the dialog and its backdrop fade in over the dialog token, with the standard curve", () => {
    const rule = /\.noor-dialog\[open\],\s*\.noor-dialog\[open\]::backdrop\s*\{([^}]*)\}/.exec(main);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/animation:\s*usam-fade var\(--usam-motion-duration-dialog\) var\(--usam-motion-easing-standard\) backwards;/);
    expect(tokens).toMatch(/--usam-motion-duration-dialog:\s*200ms/);
  });
  it("reduced motion switches the dialog fade off", () => {
    expect(reduce).toMatch(/\.noor-dialog\[open\],\s*\.noor-dialog\[open\]::backdrop,[^{]*\{\s*animation: none;/);
  });
});

describe("drawer and coin cue (F03 rest)", () => {
  it("the phone menu drops in over the sidebar token with the drawer curve, vertical only", () => {
    const rule = /\.mobile-panel\s*\{([^}]*)\}/.exec(main);
    expect(rule![1]).toMatch(/animation:\s*usam-drop var\(--usam-motion-duration-sidebar\) var\(--usam-motion-easing-drawer\) backwards;/);
    const drop = /@keyframes usam-drop\s*\{([\s\S]*?\})\s*\}/.exec(noComments)![1];
    expect(drop).toMatch(/translateY\(calc\(var\(--usam-motion-distance-slide\) \* -1\)\)/);
    expect(drop).not.toMatch(/translateX|translate\(|rotate|scale|skew/);
  });
  it("the coin-earned number rises in once, over the page-fade token", () => {
    const rule = /\.coin-earned\s*\{([^}]*)\}/.exec(main);
    expect(rule![1]).toMatch(/animation:\s*usam-rise var\(--usam-motion-duration-page-fade\) var\(--usam-motion-easing-standard\) backwards;/);
  });
  it("reduced motion switches both off", () => {
    expect(reduce).toMatch(/\.mobile-panel,\s*\.coin-earned\s*\{\s*animation: none;/); // the same block that switches off the dialog fade
  });
  it("the game page sets coin-earned only when the balance went up, and clears it for the next question", () => {
    const game = read("components/game-page.tsx");
    expect(game).toContain("setEarned(j.balance>balance)");
    expect(game).toContain("setEarned(false)");
    expect(game).toContain("<strong key={balance} className={earned?'coin-earned':undefined}>{balance}</strong>");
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

describe("UX notes from PR 42", () => {
  it("every button style that lifts on hover gets the 160ms hover, and reduced motion turns it off", () => {
    const hover = main.slice(main.indexOf("transition-duration") - 400, main.indexOf("transition-duration"));
    for (const b of [".header-cta", ".btn-primary", ".btn-outline", ".btn-light"]) {
      expect(hover, b).toContain(b);
      expect(reduce, b).toContain(b);
    }
  });
  it("card delays go up one 40ms step at a time with no gap, and the 8th card on takes the next step", () => {
    const steps = [...main.matchAll(/:nth-child\((\d+)\)\s*\{\s*animation-delay:\s*([^;]+);/g)].map((m) => {
      const v = m[2].trim();
      const n = v === "0ms" ? 0 : v === "var(--usam-motion-duration-stagger)" ? 1 : Number(/\*\s*(\d+)\)$/.exec(v)?.[1]);
      return [Number(m[1]), n];
    });
    expect(steps.map((x) => x[0])).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const [child, n] of steps) expect(n, "card " + child).toBe(child - 1);
    const rest = /backwards;\s*animation-delay:\s*calc\(var\(--usam-motion-duration-stagger\)\s*\*\s*(\d+)\)/.exec(main);
    expect(Number(rest?.[1])).toBe(7);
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
