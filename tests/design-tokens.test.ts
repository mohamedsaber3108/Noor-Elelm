import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Matrix S01: one design-tokens file; colour roles point at the brand variables, no new colour, 4 px spacing scale.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/tokens.css").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = read("app/globals.css");
const tokens = Object.fromEntries([...css.matchAll(/(--noor-[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

describe("design tokens", () => {
  it("is loaded by the layout right after the motion tokens, before globals.css", () => {
    const l = read("app/layout.tsx");
    expect(l.indexOf("import \x22./styles/tokens.css\x22;")).toBeGreaterThan(l.indexOf("import \x22./styles/motion-tokens.css\x22;"));
    expect(l.indexOf("import \x22./styles/tokens.css\x22;")).toBeLessThan(l.indexOf("import \x22./globals.css\x22;"));
  });
  it("adds no colour: every colour role is a var() of a brand variable defined in both themes", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    const roles = Object.entries(tokens).filter(([k]) => !/space|radius|font|text-(sm|md|lg|xl)/.test(k));
    expect(roles.length).toBeGreaterThanOrEqual(10);
    for (const [k, v] of roles) {
      const m = /^var\((--[a-z0-9-]+)\)$/.exec(v);
      expect(m, k).not.toBeNull();
      expect(globals, k + " light").toMatch(new RegExp(":root\\{(?:[^}]*;)?\\s*" + m![1] + ":"));
      expect(globals, k + " dark").toMatch(new RegExp(":root\\[data-theme=dark\\]\\{(?:[^}]*;)?\\s*" + m![1] + ":"));
    }
  });
  it("spacing follows the 4 px scale and radii are whole pixels", () => {
    const space = Object.entries(tokens).filter(([k]) => k.includes("space"));
    expect(space.length).toBe(8);
    for (const [k, v] of space) expect(Number(v.replace("px", "")) % 4, k).toBe(0);
    for (const [k, v] of Object.entries(tokens).filter(([k]) => k.includes("radius"))) expect(v, k).toMatch(/^\d+px$/);
  });
  it("names the self-hosted families only", () => {
    expect(tokens["--noor-font-ui"]).toContain("IBM Plex Sans Arabic");
    expect(tokens["--noor-font-display"]).toContain("Amiri");
    expect(tokens["--noor-font-latin"]).toContain("Inter");
  });
});
