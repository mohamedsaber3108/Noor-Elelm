import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Matrix F02 rest: section backgrounds come from the brand variables, so the night theme
// changes them too, and text on them keeps WCAG AA contrast (4.5:1) in both themes.
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const theme = (sel: string) => Object.fromEntries([...new RegExp(sel.replace(/[[\]]/g, "\\$&") + "\\{([^}]*)\\}").exec(css)![1].matchAll(/(--[a-z0-9-]+):#([0-9a-f]{6}|[0-9a-f]{3})(?=[;}]|$)/g)].map((m) => [m[1], "#" + (m[2].length === 3 ? [...m[2]].map((c) => c + c).join("") : m[2])]));
const themes = { light: theme(":root"), dark: theme(":root[data-theme=dark]") };
const rule = (sel: string) => {
  const m = new RegExp("(?:^|\\})" + sel.replace(/[.>]/g, "\\$&") + "\\{([^}]*)\\}").exec(css);
  expect(m, sel).not.toBeNull();
  return Object.fromEntries(m![1].split(";").map((d) => [d.slice(0, d.indexOf(":")), d.slice(d.indexOf(":") + 1)]));
};
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const resolve = (v: string, t: Record<string, string>): number[] => {
  const mix = /^color-mix\(in srgb,var\((--[a-z0-9-]+)\) (\d+)%,var\((--[a-z0-9-]+)\)\)$/.exec(v);
  if (mix) { const a = rgb(t[mix[1]]), b = rgb(t[mix[3]]), p = Number(mix[2]) / 100; return a.map((x, i) => x * p + b[i] * (1 - p)); }
  const plain = /^var\((--[a-z0-9-]+)\)$/.exec(v);
  expect(plain, v).not.toBeNull();
  return rgb(t[plain![1]]);
};
const lum = (c: number[]) => { const [r, g, b] = c.map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const sections = [".path-one", ".path-two", ".path-three", ".kids-banner", ".review-warning", ".draft-badge"];

describe("page backgrounds from tokens (F02)", () => {
  it("uses no literal colour for these section backgrounds and their text", () => {
    for (const sel of sections) {
      const r = rule(sel);
      expect(r.background, sel).not.toMatch(/#|\brgba?\(|hsla?\(/);
      expect(r.color, sel).not.toMatch(/#|\brgba?\(|hsla?\(/);
    }
  });
  it("the kids banner glyph (large text) is 3:1 or more on the banner in both themes", () => {
    const glyph = rule(".kids-banner>span").color;
    for (const [name, t] of Object.entries(themes)) expect(ratio(resolve(rule(".kids-banner").background, t), resolve(glyph, t)), name).toBeGreaterThanOrEqual(3);
  });
  it("the contrast check fails a bad pair (negative control: gold text on the light surface)", () => {
    expect(ratio(resolve("var(--gold)", themes.light), resolve("var(--surface)", themes.light))).toBeLessThan(4.5);
    expect(ratio(resolve("color-mix(in srgb,var(--green) 13%,var(--surface))", themes.dark), resolve("var(--deep)", themes.dark))).toBeLessThan(3);
  });
  it("the page focus ring (brand green) is 3:1 or more on each of them, and the fixed-light ring rule no longer lists them", () => {
    const focus = readFileSync(new URL("../app/styles/focus.css", import.meta.url), "utf8");
    for (const sel of sections) {
      expect(focus, sel).not.toContain(sel + ",");
      expect(focus, sel).not.toContain(sel + ")");
      for (const [name, t] of Object.entries(themes)) expect(ratio(resolve(rule(sel).background, t), rgb(t["--green"])), sel + " " + name).toBeGreaterThanOrEqual(3);
    }
  });
  it("night theme: the review warning sits on the plain surface, not a gold-on-green tint that reads olive (PR 70 judges)", () => {
    expect(css).toContain(":root[data-theme=dark] .review-warning{background:var(--surface)}");
    const r = rule(".review-warning");
    expect(ratio(resolve("var(--surface)", themes.dark), resolve(r.color, themes.dark)), "night text on the plain fill").toBeGreaterThanOrEqual(4.5);
  });
  it("borders: every one of these sections with a border keeps it 3:1 or more against its fill and the page, both themes (PR 70 judges)", () => {
    const fills: Record<string, Record<string, string>> = { dark: { ".review-warning": "var(--surface)" } };
    let checked = 0;
    for (const sel of sections) {
      const border = /^\d+px solid (.+)$/.exec(rule(sel).border ?? "");
      if (!border) continue;
      checked++;
      expect(border[1], sel).not.toMatch(/#|\brgba?\(|hsla?\(/);
      for (const [name, t] of Object.entries(themes)) {
        const fill = resolve(fills[name]?.[sel] ?? rule(sel).background, t);
        const edge = resolve(border[1], t);
        expect(ratio(edge, fill), sel + " " + name + " vs fill").toBeGreaterThanOrEqual(3);
        expect(ratio(edge, rgb(t["--bg"])), sel + " " + name + " vs page").toBeGreaterThanOrEqual(3);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(1);
  });
  it("keeps text at 4.5:1 or more in the light and the night theme", () => {
    for (const sel of sections) {
      const r = rule(sel);
      for (const [name, t] of Object.entries(themes)) {
        expect(ratio(resolve(r.background, t), resolve(r.color, t)), sel + " " + name).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
