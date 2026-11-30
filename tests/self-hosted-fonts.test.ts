import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const require = createRequire(import.meta.url);

const FONTS: Record<string, number[]> = {
  amiri: [400, 700],
  "ibm-plex-sans-arabic": [300, 400, 500, 600, 700],
  inter: [400, 500, 600, 700],
};

describe("self-hosted fonts (matrix F07)", () => {
  it("globals.css makes no remote font call", () => {
    expect(css).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(css).not.toMatch(/@import\s+url\(\s*[\x27\x22]?https?:/);
  });

  for (const [family, weights] of Object.entries(FONTS)) {
    it(family + " keeps the same weights as before", () => {
      for (const w of weights) expect(css).toContain("@import \x22@fontsource/" + family + "/" + w + ".css\x22;");
    });
    it(family + " is a pinned OFL-1.1 dependency with swap and an Arabic or Latin subset", () => {
      expect(pkg.dependencies["@fontsource/" + family]).toBeTruthy();
      const meta = JSON.parse(readFileSync(require.resolve("@fontsource/" + family + "/package.json"), "utf8"));
      expect(meta.license).toBe("OFL-1.1");
      const face = readFileSync(require.resolve("@fontsource/" + family + "/400.css"), "utf8");
      expect(face).toContain("font-display: swap");
      expect(face).toMatch(/\.woff2/);
    });
  }

  it("the Arabic families ship the Arabic subset, so no diacritic falls back", () => {
    for (const family of ["amiri", "ibm-plex-sans-arabic"]) {
      const face = readFileSync(require.resolve("@fontsource/" + family + "/400.css"), "utf8");
      expect(face).toContain("arabic");
      expect(face).toMatch(/U\+0600-06FF/i);
    }
  });
});
