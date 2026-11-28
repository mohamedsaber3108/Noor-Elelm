import { describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:workers";
import { GET } from "@/app/api/admin/kpis/route";
import { ADMIN_NAV } from "@/lib/admin-shell";
import { isKnownRoute } from "@/lib/routes";
import type { Kpi, KpiReport } from "@/lib/learner-kpis";
import { call, db, seedUser, setEnv, signIn, signInUnverified } from "./helpers";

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

const suspend = (id: string) => db().prepare("UPDATE users SET suspended_at=datetime('now') WHERE id=?").bind(id).run();
const TEN_DAYS_AGO = () => new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 19).replace("T", " ");

describe("period windows, suspended users and staff rows", () => {
  it("a row 10 days old is in the 30 day window and not in the 7 day window", async () => {
    await signIn("admin");
    const a = await seedUser("learner");
    const t = TEN_DAYS_AGO();
    await attempt(a.id, 1, t); await coin(a.id, 4, t); await lesson(a.id, "l10", t);
    const j = await (await get()).json() as KpiReport;
    for (const id of ["activeLearners", "coins", "completion"]) {
      expect(val(kpi(j, id), 7), id).toBe(0);
      expect(val(kpi(j, id), 30), id).toBe(id === "coins" ? 4 : 1);
    }
    expect(val(kpi(j, "quizAccuracy"), 7)).toBeNull();
    expect(val(kpi(j, "quizAccuracy"), 30)).toBe(100);
  });
  it("a suspended learner is left out of every KPI", async () => {
    await signIn("admin");
    const a = await seedUser("learner");
    await attempt(a.id, 1); await coin(a.id, 9); await lesson(a.id, "ls1");
    await suspend(a.id);
    const j = await (await get()).json() as KpiReport;
    expect(val(kpi(j, "activeLearners"), 7)).toBe(0);
    expect(val(kpi(j, "quizAccuracy"), 7)).toBeNull();
    expect(val(kpi(j, "coins"), 7)).toBe(0);
    expect(val(kpi(j, "completion"), 7)).toBe(0);
    for (const id of ["activeLearners", "quizAccuracy", "coins", "completion"]) expect(kpi(j, id).definition).toContain("الموقوفين");
  });
  it("staff rows are left out of coins, accuracy and completion", async () => {
    const admin = await signIn("admin");
    await attempt(admin.id, 1); await coin(admin.id, 50); await lesson(admin.id, "st1");
    const j = await (await get()).json() as KpiReport;
    expect(val(kpi(j, "quizAccuracy"), 7)).toBeNull();
    expect(val(kpi(j, "coins"), 7)).toBe(0);
    expect(val(kpi(j, "completion"), 7)).toBe(0);
  });
  it("coins count only grants (delta above 0)", async () => {
    await signIn("admin");
    const a = await seedUser("learner");
    await coin(a.id, 10); await coin(a.id, -4);
    expect(val(kpi(await (await get()).json() as KpiReport, "coins"), 7)).toBe(10);
  });
  it("source labels have no raw table names", async () => {
    await signIn("admin");
    const j = await (await get()).json() as KpiReport;
    for (const k of j.kpis) expect(k.source).not.toMatch(/[A-Za-z_]/);
  });
});

describe("denied and failing requests", () => {
  it("writes an ADMIN_DENIED audit row for a refused reviewer", async () => {
    const u = await signIn("reviewer");
    expect((await get()).status).toBe(403);
    const rows = (await db().prepare("SELECT * FROM audit_events WHERE action='ADMIN_DENIED' ORDER BY seq").all<Record<string, string>>()).results;
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ actor_id: u.id, actor_role: "reviewer", target_id: "GET /api/admin/kpis", result: "denied" });
  });
  it("a failing query returns 500 with no numbers, no detail, and logs the error", async () => {
    await signIn("admin");
    const real = env.DB;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // Only SQL that touches the KPI tables fails; auth queries pass through to the real DB.
    const d = real as unknown as { prepare: (sql: string) => unknown };
    setEnv("DB", new Proxy(d, {
      get(t, p) {
        if (p === "prepare") return (sql: string) => {
          if (/quiz_attempts|point_ledger/.test(sql)) throw new Error("secret-sql-detail");
          return t.prepare(sql);
        };
        const v = Reflect.get(t, p);
        return typeof v === "function" ? v.bind(t) : v;
      },
    }));
    try {
      const res = await get();
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ error: "KPI_QUERY_FAILED" });
      expect(text).not.toContain("secret");
      expect(log).toHaveBeenCalled();
    } finally {
      setEnv("DB", real);
      log.mockRestore();
    }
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
