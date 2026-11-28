import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { logoSize } from "@/components/usam-logo";

// Source checks (no browser runner here), same style as reset-pages-labels.test.ts.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const logo = read("../components/usam-logo.tsx");
const exp = read("../components/experience.tsx");
const layout = read("../app/layout.tsx");
const css = read("../app/globals.css");
const tokens = read("../app/styles/motion-tokens.css");

describe("UsamLogo", () => {
  it("renders an img with alt USAM, width, height and async decoding", () => {
    expect(logo).toContain('alt="USAM"');
    expect(logo).toContain("width={width}");
    expect(logo).toContain("height={height}");
    expect(logo).toContain('decoding="async"');
    expect(logo).toContain("/brand/usam-navigation-logo.png");
    expect(logo).toContain("/brand/usam-logo.png");
  });
  it("keeps the aspect ratio of each file", () => {
    expect(logoSize("nav", 559)).toEqual({ width: 1000, height: 559 });
    expect(logoSize("full", 491)).toEqual({ width: 900, height: 491 });
  });
  it("is shown in the header and in the footer", () => {
    const header = exp.slice(exp.indexOf("function AppHeader"), exp.indexOf("function SectionTitle"));
    const footer = exp.slice(exp.indexOf("function Footer"), exp.indexOf("export default function Experience"));
    expect(header).toContain("<UsamLogo");
    expect(footer).toContain("<UsamLogo");
  });
  it("wraps every page in the header and footer", () => {
    expect(exp).toContain("<AppHeader dark={dark} setDark={setDark}/>{page}<Footer/>");
  });
});

describe("motion tokens", () => {
  it("are imported by the layout (no Tailwind here, so no @theme map)", () => {
    expect(layout).toContain('import "./styles/motion-tokens.css"');
    expect(css).not.toContain("@theme");
  });
  it("keep the reduced-motion block in the token file and in globals.css", () => {
    expect(tokens).toContain("@media (prefers-reduced-motion: reduce)");
    expect(tokens).toContain("--usam-motion-duration-hover: 0.01ms");
    expect(css).toContain("@media(prefers-reduced-motion:reduce)");
  });
});
