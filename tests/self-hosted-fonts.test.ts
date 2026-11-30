import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

// Self-hosted fonts (matrix F07 and its follow-up): arabic and latin faces only, each with the package unicode-range.
const globals = readFileSync("app/globals.css", "utf8");
const css = readFileSync("app/styles/fonts.css", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const lock = readFileSync("pnpm-lock.yaml", "utf8");
const require = createRequire(import.meta.url);

// Family -> [subsets, weights]. Same families and weights as the old Google Fonts link; only the scripts the site uses.
const FONTS: Record<string, [string[], number[]]> = {
  amiri: [["arabic", "latin"], [400, 700]],
  "ibm-plex-sans-arabic": [["arabic", "latin"], [300, 400, 500, 600, 700]],
  inter: [["latin"], [400, 500, 600, 700]],
};
const faces = [...css.matchAll(/\/\* ([a-z0-9-]+) \*\/\s*@font-face \{([\s\S]*?)\}/g)].map((m) => ({ name: m[1], body: m[2] }));
/** The same face as the package declares it (its own weight file, all subsets). */
const pkgFace = (family: string, name: string) => {
  const w = /-(\d{3})-normal$/.exec(name)![1];
  const src = readFileSync(require.resolve("@fontsource/" + family + "/" + w + ".css"), "utf8");
  return new RegExp("/\\* " + name + " \\*/\\s*@font-face \\{([\\s\\S]*?)\\}").exec(src)?.[1] ?? "";
};
const range = (body: string) => /unicode-range:\s*([^;]+);/.exec(body)?.[1];

describe("self-hosted fonts (matrix F07)", () => {
  it("makes no remote font call, and globals.css loads the fonts file first", () => {
    for (const f of [globals, css]) {
      expect(f).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
      expect(f).not.toMatch(/url\(\s*[\x27\x22]?https?:/);
    }
    expect(globals.indexOf("@import \x22./styles/fonts.css\x22;")).toBeGreaterThan(-1);
    expect(globals.indexOf("@import \x22./styles/fonts.css\x22;")).toBeLessThan(globals.indexOf(":root{"));
    expect(globals).not.toContain("@fontsource/");
  });

  it("declares exactly the needed faces: no cyrillic, greek, vietnamese or latin-ext, woff2 only", () => {
    const want = Object.entries(FONTS).flatMap(([f, [subs, ws]]) => ws.flatMap((w) => subs.map((s) => f + "-" + s + "-" + w + "-normal")));
    expect(faces.map((x) => x.name).sort()).toEqual([...want].sort());
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rules).not.toMatch(/cyrillic|greek|vietnamese|latin-ext/);
    expect(rules).not.toMatch(/\.woff[^2]/);
  });

  for (const [family, [subs, weights]] of Object.entries(FONTS)) {
    it(family + " is an OFL-1.1 dependency, locked at 5.3.0", () => {
      expect(pkg.dependencies["@fontsource/" + family]).toBeTruthy();
      expect(lock).toContain("\x27@fontsource/" + family + "@5.3.0\x27");
      const meta = JSON.parse(readFileSync(require.resolve("@fontsource/" + family + "/package.json"), "utf8"));
      expect(meta.license).toBe("OFL-1.1");
    });
    for (const w of weights) for (const s of subs) {
      const name = family + "-" + s + "-" + w + "-normal";
      it(name + " matches the package face: family, weight, swap, unicode-range, and a file that exists", () => {
        const ours = faces.find((x) => x.name === name)!.body;
        const theirs = pkgFace(family, name);
        expect(theirs).not.toBe("");
        for (const k of ["font-family", "font-style", "font-weight", "font-display"]) {
          expect(new RegExp(k + ":[^;]+;").exec(ours)?.[0], k).toBe(new RegExp(k + ":[^;]+;").exec(theirs)?.[0]);
        }
        expect(ours).toContain("font-display: swap");
        expect(range(ours)).toBeTruthy();
        expect(range(ours)).toBe(range(theirs));
        const file = /url\(\x22([^\x22]+)\x22\)/.exec(ours)![1];
        expect(file).toBe("../../node_modules/@fontsource/" + family + "/files/" + name + ".woff2");
        expect(() => readFileSync(new URL("../app/styles/" + file, import.meta.url))).not.toThrow();
      });
    }
  }

  it("the Arabic faces cover the Arabic block, so no diacritic falls back", () => {
    for (const f of faces.filter((x) => x.name.includes("-arabic-") && !x.name.startsWith("ibm-plex-sans-arabic-latin"))) {
      expect(range(f.body), f.name).toMatch(/U\+0600-06FF/i);
    }
  });
});
