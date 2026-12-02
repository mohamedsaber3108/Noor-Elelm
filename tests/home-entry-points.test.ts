import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Matrix F05 rest (entry points): the three reader paths sit right under the first screen, before the long sections.
const src = readFileSync(new URL("../components/experience.tsx", import.meta.url), "utf8");
const start = src.indexOf("function Home(){");
const home = src.slice(start, src.indexOf("\n", start)); // Home is one line in experience.tsx
const order = [...home.matchAll(/<section className="([^"]+)"/g)].map((m) => m[1]);

describe("home entry points (F05)", () => {
  it("puts the three reader paths straight after the hero and the trust strip", () => {
    expect(order.slice(0, 3)).toEqual(["hero", "section pathways", "section intro-section"]);
    expect(home.indexOf('className="trust-strip"')).toBeLessThan(home.indexOf('className="section pathways"'));
    expect(home.indexOf('className="trust-strip"')).toBeGreaterThan(home.indexOf('className="hero"'));
  });
  it("keeps every other home section, once each, in the same order as before", () => {
    expect(order).toEqual(["hero", "section pathways", "section intro-section", "section worlds-section", "section feature-split", "section editorial-grid", "section mosque-promo", "section method-banner"]);
  });
  it("the paths lead to the three track pages", () => {
    const paths = home.slice(home.indexOf('className="section pathways"'), home.indexOf('className="section intro-section"'));
    expect([...paths.matchAll(/href="(\/tracks\/[a-z]+)"/g)].map((m) => m[1])).toEqual(["/tracks/beginner", "/tracks/family", "/tracks/researcher"]);
  });
});
