import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/admin/kpis/route";
import { ADMIN_NAV } from "@/lib/admin-shell";
import { isKnownRoute } from "@/lib/routes";
import type { Kpi, KpiReport } from "@/lib/learner-kpis";
import { call, db, seedUser, signIn, signInUnverified } from "./helpers";

const get = () => GET(call("GET", "/api/admin/kpis"));
const OLD = "2020-01-01 00:00:00";
const attempt = (user: string, correct: number, created = "") =>
  db().prepare(`INSERT INTO quiz_attempts(id,user_id,question_id,answer_key,correct${created ? ",created_at" : ""}) VALUES(?,?,?,?,?${created ? ",?" : ""})`)
    .bind(...[crypto.randomUUID(), user, "t01", "a", correct, ...(created ? [created] : [])]).run();
const coin = (user: string, delta: number, created = "") =>
  db().prepare(`INSERT INTO point_ledger(id,user_id,question_id,kind,delta,attempt_id${created ? ",created_at" : ""}) VALUES(?,?,?,?,?,?${created ? ",?" : ""})`)
    .bind(...[crypto.randomUUID(), user, crypto.randomUUID(), "FIRST_CORRECT", delta, "a1", ...(created ? [created] : [])]).run();
const lesson = (user: string, id: string, created = "") =>
  db().prepare(`INSERT INTO progress(user_id,lesson_id${created ? ",completed_at" : ""}) VALUES(?,?${created ? ",?" : ""})`)
    .bind(...[user, id, ...(created ? [created] : [])]).run();
const kpi = (j: KpiReport, id: string) => j.kpis.find((k) => k.id === id)!;
const val = (k: Kpi, days: number) => (k.available ? k.periods.find((p) => p.days === days)!.value : undefined);

describe("GET /api/admin/kpis access", () => {
  it("refuses no session, learner, reviewer and admin without MFA with 403 or 401", async () => {
    expect((await get()).status).toBe(403);
    await signIn("learner");
    expect((await get()).status).toBe(403);
    await signIn("reviewer");
    expect((await get()).status).toBe(403);
    await signInUnverified("admin");
    expect([401, 403]).toContain((await get()).status);
  });
  it("answers an admin with no-store", async () => {
    await signIn("admin");
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("counts equal seeded rows", () => {
  it("counts learners, accuracy, coins and completions by period", async () => {
    await signIn("admin");
    const a = await seedUser("learner"), b = await seedUser("learner"), c = await seedUser("learner");
    await attempt(a.id, 1); await attempt(a.id, 0); await attempt(b.id, 1); await attempt(b.id, 1);
    await attempt(c.id, 0, OLD); // old: outside both periods
    await coin(a.id, 5); await coin(b.id, 3); await coin(c.id, 100, OLD);
    await lesson(a.id, "l1"); await lesson(a.id, "l2"); await lesson(c.id, "l3", OLD);
    const j = await (await get()).json() as KpiReport;
    expect(val(kpi(j, "activeLearners"), 7)).toBe(2);
    expect(val(kpi(j, "activeLearners"), 30)).toBe(2);
    expect(val(kpi(j, "quizAccuracy"), 7)).toBe(75);
    expect(val(kpi(j, "coins"), 30)).toBe(8);
    expect(val(kpi(j, "completion"), 7)).toBe(2);
  });
  it("one more completion changes the count by exactly one", async () => {
    await signIn("admin");
    const a = await seedUser("learner");
    const before = val(kpi(await (await get()).json() as KpiReport, "completion"), 30) as number;
    await lesson(a.id, "l9");
    expect(val(kpi(await (await get()).json() as KpiReport, "completion"), 30)).toBe(before + 1);
  });
  it("staff activity does not count as an active learner", async () => {
    const admin = await signIn("admin");
    const before = val(kpi(await (await get()).json() as KpiReport, "activeLearners"), 7) as number;
    await attempt(admin.id, 1);
    expect(val(kpi(await (await get()).json() as KpiReport, "activeLearners"), 7)).toBe(before);
  });
});

describe("shape", () => {
  it("every KPI has a definition, a period or reason, a source and updatedAt", async () => {
    await signIn("admin");
    const j = await (await get()).json() as KpiReport;
    expect(j.kpis.length).toBeGreaterThanOrEqual(5);
    for (const k of j.kpis) {
      expect(k.definition.length).toBeGreaterThan(5);
      expect(k.source.length).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(k.updatedAt))).toBe(false);
      if (k.available) expect(k.periods.map((p) => p.days)).toEqual([7, 30]);
      else expect(k.reason.length).toBeGreaterThan(5);
      expect(`${k.label}${k.definition}`).not.toMatch(/[A-Za-z]/);
    }
  });
  it("an unavailable KPI is never 0, and accuracy with no attempts is null, not 0", async () => {
    await signIn("admin");
    const j = await (await get()).json() as KpiReport;
    const drop = kpi(j, "dropOff");
    expect(drop.available).toBe(false);
    expect(JSON.stringify(drop)).not.toMatch(/"value"/);
    const acc = kpi(j, "quizAccuracy");
    if (acc.available) for (const p of acc.periods) { expect(p.value).toBeNull(); expect(p.note).toBeTruthy(); }
  });
  it("the page is routed and in the admin nav", () => {
    expect(isKnownRoute(["admin", "kpis"])).toBe(true);
    expect(ADMIN_NAV.some((i) => i.href === "/admin/kpis")).toBe(true);
  });
});
