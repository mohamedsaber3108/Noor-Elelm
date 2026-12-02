import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUT as adminPut } from "@/app/api/admin/settings/route";
import { GET as publicGet } from "@/app/api/settings/route";
import { FREE_TIER_NOTE_AR } from "@/lib/settings";
import { call, signIn } from "./helpers";

// Order 019 O19-10d: no price typed in the frontend; the free-tier line is an audited setting that refuses digits.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const pricing = (() => { const e = read("components/experience.tsx"); const i = e.indexOf("function Pricing("); return e.slice(i, e.indexOf("\nfunction ", i + 1)); })();
const set = (value: unknown) => adminPut(call("PUT", "/api/admin/settings", { key: "site.free_tier_note_ar", value, reason: "Owner asked for this pricing line." }));

describe("pricing copy (O19-10d)", () => {
  it("the pricing page types no price: no digits next to a currency, no number in a card", () => {
    expect(pricing).not.toMatch(/جنيه|EGP|\$|USD|ريال|درهم/);
    expect(pricing).not.toMatch(/<strong>[^<{]*[0-9\u0660-\u0669]/);
    expect(pricing).toContain("textOr(ps[\x27site.free_tier_note_ar\x27],\x27" + FREE_TIER_NOTE_AR + "\x27)");
  });
  it("the free-tier line is public, editable by an admin, and refuses any digit", async () => {
    expect((await (await publicGet()).json()).settings["site.free_tier_note_ar"]).toBe(FREE_TIER_NOTE_AR);
    await signIn("admin");
    expect((await set("مجاني للمتعلمين حاليًا")).status).toBe(200);
    for (const v of ["0 جنيه", "٥٠ جنيه", "۵ ريال", "５ جنيه", "free for 30 days"]) expect((await set(v)).status, v).toBe(400);
    expect((await (await publicGet()).json()).settings["site.free_tier_note_ar"]).toBe("مجاني للمتعلمين حاليًا");
  });
  it("the Rewards page no longer states a fixed number of points (the amount is the admin setting from #65)", () => {
    const e = read("components/experience.tsx");
    const r = e.slice(e.indexOf("function Rewards("), e.indexOf("\nfunction ", e.indexOf("function Rewards(") + 1));
    expect(r).not.toContain("نقطة واحدة فقط");
    expect(r).toContain("قد تحصل على نقاط"); // true even when an admin sets points to 0
    expect(r).toContain("وقد يوقفها");
    expect(r).toContain("النقاط ليست مالًا");
  });
});
