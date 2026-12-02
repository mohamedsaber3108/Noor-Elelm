import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POST as answer } from "@/app/api/quiz/answer/route";
import { GET as publicGet } from "@/app/api/settings/route";
import { PUT as adminPut } from "@/app/api/admin/settings/route";
import { trialQuestions } from "@/lib/quiz-bank";
import { POINTS_CHOICES, firstCorrectPoints } from "@/lib/settings";
import { call, count, db, signIn } from "./helpers";

// Order 019 O19-10a: points for a first correct answer come from an audited admin setting, not from code. Points are not money.
const q = trialQuestions.find((x) => x.id === "t01")!;
const REASON = "Owner asked for this change in points.";
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const setPoints = async (value: unknown) => (await adminPut(call("PUT", "/api/admin/settings", { key: "points.first_correct", value, reason: REASON }))).status;
async function answerOnce() {
  const u = await signIn("learner");
  const token = crypto.randomUUID();
  await db().prepare("INSERT INTO quiz_served(token,user_id,question_id,expires_at) VALUES(?,?,?,datetime(\x27now\x27,\x27+15 minutes\x27))").bind(token, u.id, q.id).run();
  const j = await (await answer(call("POST", "/api/quiz/answer", { questionId: q.id, answerKey: q.correct, token }))).json();
  return { j, ledger: await count("SELECT COALESCE(SUM(delta),0) AS n FROM point_ledger WHERE user_id=?", u.id) };
}

describe("points rule (points.first_correct)", () => {
  it("default is 1 point, as before", async () => {
    const { j, ledger } = await answerOnce();
    expect(j).toMatchObject({ correct: true, coinsAwarded: 1, balance: 1 });
    expect(ledger).toBe(1);
  });
  it("an admin sets 3: the next first correct answer gives 3, and the change is audited", async () => {
    await signIn("admin");
    expect(await setPoints("3")).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=\x27SETTING_CHANGED\x27 AND target_id=\x27points.first_correct\x27")).toBe(1);
    const { j, ledger } = await answerOnce();
    expect(j).toMatchObject({ coinsAwarded: 3, balance: 3 });
    expect(ledger).toBe(3);
  });
  it("0 stops new points: no ledger row, coinsAwarded 0, the answer is still marked correct", async () => {
    await signIn("admin");
    expect(await setPoints("0")).toBe(200);
    const { j, ledger } = await answerOnce();
    expect(j).toMatchObject({ correct: true, coinsAwarded: 0, balance: 0 });
    expect(ledger).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM point_ledger")).toBe(0);
  });
  it("only the fixed choices are accepted; a number, 4, 1000 or text is refused and nothing changes", async () => {
    expect(POINTS_CHOICES).toEqual(["0", "1", "2", "3", "5"]);
    await signIn("admin");
    for (const v of [3, "4", "1000", "-1", "two", ""]) expect(await setPoints(v), String(v)).toBe(400);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=\x27SETTING_CHANGED\x27")).toBe(0);
  });
  it("at 3, a repeat of the same token still gives no new points", async () => {
    await signIn("admin");
    expect(await setPoints("3")).toBe(200);
    const u = await signIn("learner");
    const token = crypto.randomUUID();
    await db().prepare("INSERT INTO quiz_served(token,user_id,question_id,expires_at) VALUES(?,?,?,datetime(\x27now\x27,\x27+15 minutes\x27))").bind(token, u.id, q.id).run();
    const body = { questionId: q.id, answerKey: q.correct, token };
    const a = await (await answer(call("POST", "/api/quiz/answer", body))).json();
    const b = await (await answer(call("POST", "/api/quiz/answer", body))).json();
    expect([a.coinsAwarded, b.coinsAwarded, b.balance]).toEqual([3, 0, 3]);
  });
  it("fails closed: a settings read error (not a missing table) gives 0 points; a missing table gives the default 1", async () => {
    const broken = { prepare: () => { throw new Error("D1_ERROR: database is locked"); } } as unknown as D1Database;
    expect(await firstCorrectPoints(broken)).toBe(0);
    const noTable = { prepare: () => ({ all: async () => { throw new Error("no such table: settings"); } }) } as unknown as D1Database;
    expect(await firstCorrectPoints(noTable)).toBe(1);
    expect(await firstCorrectPoints(undefined)).toBe(1);
  });
  it("a reviewer cannot change it", async () => {
    await signIn("reviewer");
    expect(await setPoints("5")).toBe(403);
  });
  it("is not public: GET /api/settings does not show it", async () => {
    const j = await (await publicGet()).json();
    expect(Object.keys(j.settings)).not.toContain("points.first_correct");
  });
  it("the settings page offers the same choices as a select, with an Arabic label saying points are not money", () => {
    const c = read("components/admin-settings.tsx");
    expect(c).toContain("const POINTS_UI = [\x270\x27, \x271\x27, \x272\x27, \x273\x27, \x275\x27];");
    expect(c).toContain("النقاط ليست مالًا");
    expect(c).toMatch(/s\.key === \x27points\.first_correct\x27\) return <div key=\{s\.key\}>[\s\S]*<select id=\{id\}/);
    expect(read("app/api/quiz/answer/route.ts")).toContain("await firstCorrectPoints(db)");
  });
});
