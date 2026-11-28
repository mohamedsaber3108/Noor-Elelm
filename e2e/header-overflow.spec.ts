import { expect, test } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";

for (const signed of [false, true]) {
  for (const dir of ["rtl", "ltr"] as const) {
    for (const width of [320, 430]) {
      test(`header fits at ${width}px, ${signed ? "signed in" : "signed out"}, ${dir}`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width, height: 700 } });
        const page = await ctx.newPage();
        if (signed) {
          await page.route("**/api/auth/session*", (r) =>
            r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { name: "Tester" } }) }));
        }
        await page.goto(BASE + "/", { waitUntil: "networkidle" });
        await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
        await page.waitForTimeout(300);

        const m = await page.evaluate(() => {
          const header = document.querySelector(".site-header") as HTMLElement;
          const menu = document.querySelector(".mobile-menu") as HTMLElement;
          const r = menu.getBoundingClientRect();
          return {
            headerScroll: header.scrollWidth,
            headerClient: header.clientWidth,
            docScroll: document.documentElement.scrollWidth,
            docClient: document.documentElement.clientWidth,
            menuLeft: r.left,
            menuRight: r.right,
            menuVisible: getComputedStyle(menu).display !== "none" && r.width > 0,
          };
        });

        expect(m.headerScroll).toBeLessThanOrEqual(m.headerClient);
        expect(m.docScroll).toBeLessThanOrEqual(m.docClient);
        expect(m.menuVisible).toBe(true);
        expect(m.menuLeft).toBeGreaterThanOrEqual(0);
        expect(m.menuRight).toBeLessThanOrEqual(width);
        await expect(page.locator(".site-header img[alt=USAM]:visible").first()).toBeVisible();
        await ctx.close();
      });
    }
  }
}
