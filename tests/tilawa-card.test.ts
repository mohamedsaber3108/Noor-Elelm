import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TILAWA_LIMITS_AR, TILAWA_TEXT_EN, TILAWA_URL, TilawaCard } from "@/components/tilawa-card";

// Recite with Tilawa (owner request 2026-11-30, matrix F18): link-out card on /quran, limits stated, nothing embedded.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const html = renderToStaticMarkup(createElement(TilawaCard));
const css = read("app/styles/tilawa.css").replace(/\/\*[\s\S]*?\*\//g, "");
const cut = css.indexOf("@media (prefers-reduced-motion: reduce)");

describe("Tilawa card", () => {
  it("opens tilawa.dev in a new tab with noopener noreferrer and sends nothing", () => {
    const links = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(links.length).toBe(1);
    const a = links[0];
    expect(TILAWA_URL).toBe("https://tilawa.dev");
    expect(a).toContain("href=\"https://tilawa.dev\"");
    expect(a).toContain("target=\"_blank\"");
    expect(a).toContain("rel=\"noopener noreferrer\"");
    expect(a).toContain("referrerPolicy=\"no-referrer\"");
    expect(html).not.toMatch(/tilawa\.dev[?#\/]/); // no query, path or fragment: nothing about the learner goes out
  });
  it("embeds nothing: no iframe, script, embed or object, and the CSP still allows no outside frame or script", () => {
    expect(html).not.toMatch(/<(iframe|script|embed|object)\b/);
    // The card itself changes no header. Step C1 adds tilawa.dev to connect-src only behind RECITE_ALONG_ENABLED
    // (tests/recite-along.test.ts proves flag off = headers unchanged), and never to frame-src or script-src.
    const worker = read("worker/index.ts");
    const base = worker.slice(worker.indexOf("const CSP = ["), worker.indexOf("].join(", worker.indexOf("const CSP = [")));
    expect(base).not.toContain("tilawa");
    expect(worker).toContain("frame-ancestors \x27self\x27");
    expect(worker).not.toMatch(/frame-src[^;]*tilawa/);
    const pkg = JSON.parse(read("package.json"));
    const pin = pkg.dependencies?.["@tilawa/core"];
    if (pin !== undefined) expect(pin).toBe("2.0.0"); // C1 pins it exactly; nothing else named tilawa
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((k) => /tilawa/i.test(k) && k !== "@tilawa/core")).toEqual([]);
  });
  it("says every limit in Arabic: preview, no tajweed check, on device, 70 MB, microphone, outside tool", () => {
    expect(TILAWA_LIMITS_AR.length).toBe(7);
    for (const t of TILAWA_LIMITS_AR) expect(html).toContain(t);
    expect(html).not.toContain("مجانية"); // not stated by Tilawa, so not claimed
    const all = TILAWA_LIMITS_AR.join(" ");
    for (const w of ["معاينة", "التجويد", "جهازك", "٧٠ ميغابايت", "الميكروفون", "خارجية", "WebAssembly", "WebGPU"]) expect(all, w).toContain(w);
  });
  it("has the English line in an LTR block, and Arabic first", () => {
    expect(html).toContain("lang=\"en\" dir=\"ltr\">" + TILAWA_TEXT_EN.replace(/&/g, "&amp;"));
    for (const w of ["preview", "on your device", "Tilawa says no audio is uploaded", "tajweed", "70 MB", "microphone", "WebAssembly", "WebGPU is optional"]) expect(TILAWA_TEXT_EN).toContain(w);
    expect(html.indexOf(TILAWA_LIMITS_AR[0])).toBeLessThan(html.indexOf(TILAWA_TEXT_EN.slice(0, 20)));
  });
  it("is labelled for screen readers and marks the outside link", () => {
    expect(html).toMatch(/<section class="tilawa-card" aria-labelledby="tilawa-title">/);
    expect(html).toContain("id=\"tilawa-title\"");
    expect(html).toContain("<bdi lang=\"en\" dir=\"ltr\">Tilawa</bdi>");
    expect(html).toContain("class=\"tilawa-sr\"");
    expect(html).toMatch(/class="tilawa-icon" aria-hidden="true"/);
  });
  it("is placed on the Quran index page, after the notice and before the surah list", () => {
    const s = read("components/scripture.tsx");
    const q = s.slice(s.indexOf("export function QuranIndex"), s.indexOf("export function SurahDetail"));
    expect(q.indexOf("<TilawaCard/>")).toBeGreaterThan(q.indexOf("quran-notice"));
    expect(q.indexOf("<TilawaCard/>")).toBeLessThan(q.indexOf("surah-grid"));
    expect(read("app/layout.tsx")).toContain("import \"./styles/tilawa.css\";");
  });
  it("styles from theme variables with logical sides, moves once from the tokens, and stops under reduced motion", () => {
    const main = css.slice(0, cut);
    expect(main).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(main).not.toMatch(/\b(margin|padding|border)-(left|right)\b|\b(left|right):/);
    expect(main).not.toMatch(/\d(ms|s)\b|cubic-bezier|infinite|alternate/);
    expect(main).toContain("var(--usam-motion-duration-page-fade)");
    expect(main).toMatch(/animation: usam-tilawa-rise [^;]* backwards;/);
    expect(css.slice(cut)).toContain(".tilawa-card { animation: none; }");
  });
});
