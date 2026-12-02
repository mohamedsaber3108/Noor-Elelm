import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// F10 follow-up (PR 73 judges): the skip link is hidden until focused, then visible, themed and RTL-safe.
const css = readFileSync(new URL("../app/styles/a11y.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const block = (sel: string) => { const i = css.indexOf(sel + " {"); expect(i, sel).toBeGreaterThan(-1); return css.slice(i, css.indexOf("}", i)); };

describe("skip link styles", () => {
  it("moves off screen until it has focus, and comes back on focus", () => {
    expect(block(".skip-link")).toContain("transform: translateY(-200%);");
    expect(css).toMatch(/\.skip-link:focus,\s*\.skip-link:focus-visible \{\s*transform: none;/);
  });
  it("sits above the sticky header when shown", () => {
    const globals = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    const header = Number(/\.site-header\{[^}]*z-index:(\d+)/.exec(globals)![1]);
    const skip = Number(/z-index: (\d+);/.exec(block(".skip-link"))![1]);
    expect(skip).toBeGreaterThan(header);
  });
  it("the home reader paths leave a smaller gap to the next section on desktop (PR 74 judges)", () => {
    const globals = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    expect(globals).toContain(".pathways{padding-top:55px;padding-bottom:40px}");
  });
  it("keeps the skip target clear of the sticky header: measured height plus a gap, with header-only fallbacks", () => {
    const globals = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    const desk = Number(/\.header-inner\{[^}]*height:(\d+)px/.exec(globals)![1]);
    const phone = Number(/@media\(max-width:600px\)\{[^]*?\.header-inner\{height:(\d+)px/.exec(globals)![1]);
    const rules = [...css.matchAll(/#main-content \{\s*scroll-margin-block-start: calc\(var\(--noor-header-block, (\d+)px\) \+ (\d+)px\);/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(rules).toHaveLength(2);
    expect(rules[0][0]).toBeGreaterThan(desk); // the 1 px bottom border is counted
    expect(rules[1][0]).toBeGreaterThan(phone);
    for (const [, gap] of rules) expect(gap).toBeGreaterThanOrEqual(8);
  });
  it("uses theme colours and logical sides only, and no motion", () => {
    const b = block(".skip-link");
    expect(b).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(b).not.toMatch(/\b(left|right|top|bottom):/);
    expect(b).toContain("inset-inline-start");
    expect(b).not.toMatch(/transition|animation/);
  });
});
