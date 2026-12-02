import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERASE_TABLES } from "@/lib/erase-user";
import { CORRECTION_CONSENT_AR, PRIVACY_SECTIONS_AR } from "@/lib/privacy-text";
import { SETTING_KEYS } from "@/lib/settings";

// Matrix S04: privacy and consent text lives in lib/privacy-text.ts, and each claim matches the code.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const text = PRIVACY_SECTIONS_AR.map((s) => s.title + " " + s.body).join(" ");

describe("privacy text matches the code", () => {
  it("self-delete with the password exists on the account page and route", () => {
    expect(text).toContain("حذف حسابك بنفسك");
    expect(read("app/api/account/route.ts")).toMatch(/export async function DELETE/);
    expect(read("components/account-page.tsx")).toContain("DELETE");
  });
  it("deletion removes the learning data the text names, and keeps the audit log", () => {
    for (const t of ["bookmarks", "progress", "quiz_attempts", "point_ledger", "sessions"]) expect(ERASE_TABLES as readonly string[]).toContain(t);
    expect(ERASE_TABLES as readonly string[]).not.toContain("audit_events");
    expect(text).toContain("يبقى سجل التدقيق");
  });
  it("correction reports are audit rows, so they stay after deletion, and the form says so before sending", () => {
    expect(read("app/api/corrections/route.ts")).toContain("action:\x27CORRECTION_REPORT\x27");
    // Audit rows keep the actor id and the IP (source), and the text says so.
    const report = read("app/api/corrections/route.ts");
    expect(report).toContain("actorId:u.userId");
    expect(report).toContain("source:clientIp(req)");
    expect(text).toContain("معرّف حسابك وعنوان IP");
    expect(text).toContain("مجزّأة");
    expect(text).not.toContain("مشفرة");
    expect(CORRECTION_CONSENT_AR).toContain("حتى لو حذفت حسابك");
    const form = read("components/corrections.tsx");
    expect(form.indexOf("{CORRECTION_CONSENT_AR}")).toBeGreaterThan(-1);
    expect(form.indexOf("{CORRECTION_CONSENT_AR}")).toBeLessThan(form.indexOf("إرسال البلاغ"));
  });
  it("no self export exists, as the text says: the only user export is the admin one", () => {
    expect(text).toContain("لا يوجد حاليًا تصدير ذاتي");
    const exports = read("docs/routes-inventory.csv").split("\n").filter((l) => /export/.test(l.split(",")[0] ?? ""));
    expect(exports.map((l) => l.split(",")[0]).sort()).toEqual(["/api/admin/editorial/export", "/api/admin/users/export"]);
  });
  it("no ads, partner coupons or data sale, matching the settings and the rewards page", () => {
    expect(text).toContain("لا إعلانات موجهة");
    expect(SETTING_KEYS.filter((k) => /(^|[._])ads?([._]|$)|advert|partner|coupon/i.test(k))).toEqual([]);
  });
  it("the privacy page renders every section from the catalogue, nothing typed in the page", () => {
    const page = read("components/trust-pages.tsx");
    const p = page.slice(page.indexOf("export function PrivacyPage"), page.indexOf("export function TermsPage"));
    expect(p).toContain("PRIVACY_SECTIONS_AR.map(");
    expect(p).toContain("{PRIVACY_NOTICE_AR}");
    expect(p).not.toMatch(/<h2>[^{]/);
    expect(p).not.toContain("لا يوجد حاليًا زر حذف ذاتي"); // the old, wrong sentence is gone
  });
});
