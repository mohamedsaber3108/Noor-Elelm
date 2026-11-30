import { expect, test, type Page } from "@playwright/test";

// NOOR-FE-09 (matrix F10, order 019 O19-13c): reflow at 200% zoom, 24 px targets, names for controls, digit rule.
// 640 px wide is a 1280 px screen at 200% zoom; 320 px is the WCAG reflow width.
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const READING = ["/quran", "/quran/2", "/tafsir/1", "/archive", "/library", "/methodology"];
const MAIN = ["/", "/explore", "/search", "/game", "/login", "/register", "/pricing", "/privacy"];

async function open(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForTimeout(1200); // client pages fetch after load; some keep a request open, so no networkidle
}

/** Every problem on the page as a short string, so a failure names the element. */
async function findings(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const de = document.documentElement;
    if (de.scrollWidth > de.clientWidth + 1) out.push("page scrolls sideways: " + de.scrollWidth + " > " + de.clientWidth);
    const visible = (el: Element) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const tag = (el: Element) => el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : "");
    for (const el of document.querySelectorAll("button, select, input:not([type=hidden]), [role=button], [role=tab]")) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) out.push("target under 24px: " + tag(el) + " " + Math.round(r.width) + "x" + Math.round(r.height));
      const name = (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (el as HTMLElement).innerText || el.getAttribute("title") || (el as HTMLInputElement).placeholder || "").trim();
      const labelled = el.id && document.querySelector("label[for=\x22" + el.id + "\x22]");
      if (!name && !labelled && !el.closest("label")) out.push("control without a name: " + tag(el));
    }
    for (const a of document.querySelectorAll("a[href]")) {
      if (!visible(a)) continue;
      const name = (a.getAttribute("aria-label") || (a as HTMLElement).innerText || a.querySelector("img[alt]")?.getAttribute("alt") || "").trim();
      if (!name) out.push("link without a name: " + tag(a) + " " + a.getAttribute("href"));
    }
    for (const img of document.querySelectorAll("img:not([alt])")) out.push("image without alt: " + (img as HTMLImageElement).src.slice(-40));
    return out;
  });
}

for (const width of [320, 640]) {
  for (const path of [...READING, ...MAIN]) {
    test("a11y " + path + " at " + width + "px", async ({ page }) => {
      await open(page, path, width);
      expect(await findings(page)).toEqual([]);
    });
  }
}

test("text keeps its size: no text below 12px on reading pages at 320px", async ({ page }) => {
  const all: string[] = [];
  for (const path of READING) {
    await open(page, path, 320);
    const small = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12).map((el) => el.tagName.toLowerCase() + "." + (el as HTMLElement).className + " in " + ((el.parentElement as HTMLElement)?.className || el.parentElement?.tagName) + " " + getComputedStyle(el).fontSize));
    for (const x of new Set(small)) all.push(path + " " + x);
  }
  expect(all).toEqual([]);
});

test("digit rule (Q16 default): prices use Western digits, surah numbers stay Arabic-Indic", async ({ page }) => {
  await open(page, "/pricing", 640);
  const prices = await page.locator(".pricing-grid strong").allInnerTexts();
  expect(prices.length).toBeGreaterThan(0);
  for (const p of prices) expect(p, p).not.toMatch(/[\u0660-\u0669]/);
  await open(page, "/quran", 640);
  expect(await page.locator(".surah-num").first().innerText()).toBe("\u0661");
});
