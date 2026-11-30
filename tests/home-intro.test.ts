import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-05 slice 1 (matrix F05): restrained home intro, CSS only, off under reduced motion.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const body = read("app/styles/home-intro.css").replace(/\/\*[\s\S]*?\*\//g, "");
const cut = body.indexOf("@media (prefers-reduced-motion: reduce)");
const main = body.slice(0, cut);
const reduce = body.slice(cut);
const home = (() => { const e = read("components/experience.tsx"); const i = e.indexOf("function Home()"); return e.slice(i, e.indexOf("\n", i)); })();
const globals = read("app/globals.css");

describe("home intro", () => {
  it("is loaded by the layout after the other style files", () => {
    const l = read("app/layout.tsx");
    expect(l.indexOf("./styles/home-intro.css")).toBeGreaterThan(l.indexOf("./styles/pattern.css"));
    expect(l.indexOf("./styles/pattern.css")).toBeGreaterThan(l.indexOf("./globals.css"));
  });
  it("targets parts that really are on the home first screen", () => {
    for (const c of ["hero-copy", "hero-kicker", "hero-lead", "hero-buttons", "hero-trust", "hero-art", "orbit orbit-one", "orbit orbit-two", "orbit orbit-three", "hero-panel"]) expect(home, c).toContain("className=\"" + c + "\"");
    expect(home).toMatch(/<div className="hero-copy">.*<h1>/);
  });
  it("takes every time, curve, distance and scale from the tokens, and plays once", () => {
    expect(main).not.toMatch(/\d(ms|s)\b/);
    expect(main).not.toMatch(/cubic-bezier|ease-in|ease-out|linear/);
    expect(main).not.toMatch(/infinite|alternate|iteration-count/);
    expect(main).toContain("var(--usam-motion-duration-hero)");
    expect(main).toContain("var(--usam-motion-dialog-scale-from)");
    expect(main).toContain("var(--usam-motion-distance-slide)");
  });
  it("uses fill mode backwards on every animation, so hover lifts work after it and nothing is held", () => {
    const anims = [...main.matchAll(/animation:[^;]*;/g)].map((m) => m[0]);
    expect(anims.length).toBe(4);
    for (const a of anims) expect(a, a).toMatch(/\bbackwards;$/);
  });
  it("keeps the rings at their -25deg turn at every frame, and moves other parts vertically only", () => {
    expect(globals).toContain(".orbit{position:absolute;border:1px solid rgba(247,234,200,.28);border-radius:50%;transform:rotate(-25deg)}");
    const settle = /@keyframes usam-orbit-settle\s*\{([\s\S]*?\})\s*\}/.exec(main)?.[1] ?? "";
    expect((settle.match(/rotate\(-25deg\)/g) ?? []).length).toBe(2);
    const rise = /@keyframes usam-hero-rise\s*\{([\s\S]*?\})\s*\}/.exec(main)?.[1] ?? "";
    expect(rise).toContain("translateY(");
    expect(main).not.toMatch(/translateX|translate\(/);
  });
  it("is finished on the copy side in under 0.6 seconds at the token values", () => {
    const stagger = 40, fade = 250;
    const steps = [...main.matchAll(/\.hero-copy > [^{]+\{ animation-delay: calc\(var\(--usam-motion-duration-stagger\) \* (\d+)\); \}/g)].map((m) => Number(m[1]));
    expect(steps).toEqual([2, 4, 6, 8]);
    expect(Math.max(...steps) * stagger + fade).toBeLessThan(600);
  });
  it("is switched off under reduced motion for every part it animates", () => {
    expect(reduce).toContain("animation: none;");
    for (const sel of [".hero-copy > :is(.hero-kicker, h1, .hero-lead, .hero-buttons, .hero-trust)", ".hero-art,", ".hero-art > .orbit,", ".hero-art > .hero-panel"]) expect(reduce, sel).toContain(sel);
  });
  it("never blocks clicks: no pointer-events or visibility tricks", () => {
    expect(body).not.toMatch(/pointer-events|visibility|display:\s*none/);
  });
});
