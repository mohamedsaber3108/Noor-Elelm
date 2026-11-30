import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-04 (matrix F04): cross-document view transition in CSS, off under reduced motion, Back stays native.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/motion.css").replace(/\/\*[\s\S]*?\*\//g, "");

describe("page transitions", () => {
  it("opts in to cross-document view transitions only when reduced motion is not asked for", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*@view-transition \{\s*navigation: auto;\s*\}\s*\}/);
    expect((css.match(/@view-transition/g) ?? []).length).toBe(1);
  });
  it("keeps the header in place and fades the rest with the page-fade token", () => {
    expect(css).toMatch(/\.site-header \{\s*view-transition-name: site-header;\s*\}/);
    expect(css).toMatch(/::view-transition-old\(root\),\s*::view-transition-new\(root\) \{\s*animation-duration: var\(--usam-motion-duration-page-fade\);\s*animation-timing-function: var\(--usam-motion-easing-standard\);/);
  });
  it("needs no script: links stay native, nothing touches history", () => {
    const link = read("components/full-page-link.tsx");
    expect(link).toContain("return <a {...props} />;");
    expect(link).not.toMatch(/startViewTransition|history\.|preventDefault/);
  });
  it("the header name is used once, so a page never has two elements with it", () => {
    expect((css.match(/view-transition-name: site-header/g) ?? []).length).toBe(1);
  });
});
