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
  it("uses theme colours and logical sides only, and no motion", () => {
    const b = block(".skip-link");
    expect(b).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(b).not.toMatch(/\b(left|right|top|bottom):/);
    expect(b).toContain("inset-inline-start");
    expect(b).not.toMatch(/transition|animation/);
  });
});
