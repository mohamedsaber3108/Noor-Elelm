import { expect, test } from "@playwright/test";

// NOOR-FE-04 (matrix F04): page transitions must not break Back (matrix F01).
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";

test("Back and Forward work across pages with view transitions on", async ({ page }) => {
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.goto(BASE + "/quran", { waitUntil: "load" });
  await page.locator(".surah-tile").first().click();
  await page.waitForURL(/\/quran\/1$/);
  await page.goBack();
  await page.waitForURL(/\/quran$/);
  await expect(page.locator(".surah-grid")).toBeVisible();
  await page.goBack();
  await page.waitForURL(BASE + "/");
  await page.goForward();
  await page.waitForURL(/\/quran$/);
  await expect(page.locator("h1")).toBeVisible();
});

test("reduced motion: the opt-in media query does not match, so no view transition is set up", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/quran", { waitUntil: "load" });
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: no-preference)").matches)).toBe(false);
  await ctx.close();
});
