import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-06 (matrix F06): a quiet geometric background from tokens, no figures.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/pattern.css");
const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
const rawTile = /--usam-pattern-tile:\s*url\("data:image\/svg\+xml,([^"]+)"\)/.exec(body)?.[1] ?? "";
const tile = decodeURIComponent(rawTile);

describe("background pattern", () => {
  it("the layout loads it after the site styles and the motion pack", () => {
    const layout = read("app/layout.tsx");
    expect(layout.indexOf("./styles/pattern.css")).toBeGreaterThan(layout.indexOf("./styles/motion.css"));
    expect(layout.indexOf("./styles/motion.css")).toBeGreaterThan(layout.indexOf("./globals.css"));
  });
  it("its colour is the brand green token, and the tile is only a mask with no colour of its own", () => {
    expect(body).toContain("--usam-pattern-colour: var(--green);");
    expect(body).toContain("background-color: var(--usam-pattern-colour);");
    expect(body).toMatch(/[^-]mask-image: var\(--usam-pattern-tile\)/);
    expect(body).not.toMatch(/background-image/);
    expect(rawTile.length).toBeGreaterThan(0);
    expect(body.replace(rawTile, "").replaceAll("linear-gradient(to bottom, #000, transparent)", "")).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
  });
  it("the tile is lines only: two squares making an eight-point star, no figures, no script, no remote file", () => {
    expect(tile).toMatch(/^<svg xmlns=.http:\/\/www\.w3\.org\/2000\/svg./);
    expect(tile).toContain("fill=\u0027none\u0027");
    expect((tile.match(/<rect /g) ?? []).length).toBe(2);
    expect(tile).toContain("rotate(45 24 24)");
    expect(tile).not.toMatch(/<(path|image|text|script|use|foreignObject)\b|href|https?:\/\/(?!www\.w3\.org)/);
  });
  it("is faint and fades out downward, sits behind the content and takes no clicks", () => {
    const op = Number(/--usam-pattern-opacity:\s*([\d.]+)/.exec(body)?.[1]);
    expect(op).toBeGreaterThan(0);
    expect(op).toBeLessThanOrEqual(0.1);
    expect(body).toContain("linear-gradient(to bottom, #000, transparent)");
    expect(body).toContain("z-index: -1;");
    expect(body).toContain("pointer-events: none;");
    expect(body).toContain("isolation: isolate;");
  });
  it("uses logical sides so it sits the same in RTL, skips admin pages, and is hidden in print and forced colours", () => {
    expect(body).toContain("inset-inline: 0;");
    expect(body).not.toMatch(/\b(left|right):/);
    expect(body).toContain(".page-main:not(:has(.admin-shell-mark, .admin-nav))::before");
    expect(body).not.toMatch(/\.page-main:not\(:has\(\.admin-nav\)\)/);
    expect(body).toMatch(/@media print\s*\{[^}]*display: none;/);
    expect(body).toMatch(/@media \(forced-colors: active\)\s*\{[^}]*display: none;/);
  });
  it("every admin page carries the mark from AdminShell before its nav loads, and the home page main has no page-main class", () => {
    const shell = read("components/admin-shell.tsx");
    const ret = shell.slice(shell.indexOf("return <>"));
    expect(ret.indexOf("<span className=\"admin-shell-mark\" hidden />")).toBeGreaterThan(-1);
    expect(ret.indexOf("admin-shell-mark")).toBeLessThan(ret.indexOf("items.length > 0"));
    for (const f of ["admin-content", "admin-questions", "admin-users", "admin-audit", "admin-ai", "admin-kpis", "admin-settings"]) {
      const src = read("components/" + f + ".tsx");
      expect(src, f).toContain("<AdminShell");
    }
    const exp = read("components/experience.tsx");
    const home = exp.slice(exp.indexOf("<main>"), exp.indexOf("<main>") + 80);
    expect(home).toMatch(/^<main><section className="section [a-z-]+">/); // no page-main class; the first section is the reader paths since F05
  });
});
