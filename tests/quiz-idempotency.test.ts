import { describe, expect, it, vi } from "vitest";
import { POST as answer } from "@/app/api/quiz/answer/route";
import { trialQuestions } from "@/lib/quiz-bank";
import { call, count, db, signIn } from "./helpers";

// NOOR-U3-02 (U3-28, U3-15): one coin per user and question, however the answer is sent.
const q = trialQuestions.find((x) => x.id === "t01")!;
const other = trialQuestions.find((x) => x.id === "t02")!;
const wrongKey = q.options.find((o) => o.key !== q.correct)!.key;

async function serve(userId: string, questionId = q.id) {
  const token = crypto.randomUUID();
  await db().prepare("INSERT INTO quiz_served(token,user_id,question_id,expires_at) VALUES(?,?,?,datetime('now','+15 minutes'))").bind(token, userId, questionId).run();
  return token;
}
const post = (body: unknown) => answer(call("POST", "/api/quiz/answer", body));
const coins = (userId: string) => count("SELECT COALESCE(SUM(delta),0) AS n FROM point_ledger WHERE user_id=?", userId);

describe("one coin per question", () => {
  it("double submit: the repeat returns the first result, coinsAwarded 0, status 200, one coin", async () => {
    const u = await signIn("learner");
    const token = await serve(u.id);
    const body = { questionId: q.id, answerKey: q.correct, token };
    const first = await post(body);
    const again = await post(body);
    expect(first.status).toBe(200);
    expect(again.status).toBe(200);
    const a = await first.json(), b = await again.json();
    expect(a).toMatchObject({ correct: true, balance: 1, coinsAwarded: 1, trial: true });
    expect(b).toMatchObject({ correct: true, balance: 1, coinsAwarded: 0, trial: true });
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
    expect(await coins(u.id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM quiz_attempts WHERE user_id=?", u.id)).toBe(1);
  });
  it("a repeat with a different answer still returns the FIRST result", async () => {
    const u = await signIn("learner");
    const token = await serve(u.id);
    await post({ questionId: q.id, answerKey: q.correct, token });
    const again = await (await post({ questionId: q.id, answerKey: wrongKey, token })).json();
    expect(again).toMatchObject({ correct: true, coinsAwarded: 0, balance: 1 });
    expect(await coins(u.id)).toBe(1);
  });
  it("a wrong first answer is repeated as wrong, with no coin", async () => {
    const u = await signIn("learner");
    const token = await serve(u.id);
    const a = await (await post({ questionId: q.id, answerKey: wrongKey, token })).json();
    const b = await (await post({ questionId: q.id, answerKey: q.correct, token })).json();
    expect(a).toMatchObject({ correct: false, coinsAwarded: 0 });
    expect(b).toMatchObject({ correct: false, coinsAwarded: 0, balance: 0 });
    expect(await coins(u.id)).toBe(0);
  });
  it("two parallel submits (Promise.all) give one coin", async () => {
    const u = await signIn("learner");
    const token = await serve(u.id);
    const rs = await Promise.all([1, 2].map(() => post({ questionId: q.id, answerKey: q.correct, token })));
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    const bodies = await Promise.all(rs.map((r) => r.json()));
    expect(bodies.map((x) => x.coinsAwarded).sort()).toEqual([0, 1]);
    expect(await coins(u.id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM quiz_attempts WHERE user_id=?", u.id)).toBe(1);
  });
  it("two parallel submits with two different tokens for the same question give one coin", async () => {
    const u = await signIn("learner");
    const t1 = await serve(u.id), t2 = await serve(u.id);
    const rs = await Promise.all([t1, t2].map((token) => post({ questionId: q.id, answerKey: q.correct, token })));
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    expect(await coins(u.id)).toBe(1);
    expect((await Promise.all(rs.map((r) => r.json()))).map((x) => x.coinsAwarded).sort()).toEqual([0, 1]);
  });
  it("retry after a thrown error gives one coin: the failed try leaves the token usable", async () => {
    const u = await signIn("learner");
    const token = await serve(u.id);
    const body = { questionId: q.id, answerKey: q.correct, token };
    await db().prepare("CREATE TRIGGER test_ledger_down BEFORE INSERT ON point_ledger BEGIN SELECT RAISE(ABORT, 'LEDGER_DOWN'); END").run();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const failed = await post(body);
      expect(failed.status).toBe(500);
      expect(JSON.stringify(await failed.json())).not.toContain("LEDGER_DOWN");
    } finally { log.mockRestore(); }
    // The whole batch rolled back: no attempt, no coin, token not consumed.
    expect(await count("SELECT COUNT(*) AS n FROM quiz_attempts WHERE user_id=?", u.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM quiz_served WHERE token=? AND consumed_at IS NULL", token)).toBe(1);
    await db().prepare("DROP TRIGGER test_ledger_down").run();
    const retry = await (await post(body)).json();
    expect(retry).toMatchObject({ correct: true, coinsAwarded: 1, balance: 1 });
    const again = await (await post(body)).json();
    expect(again).toMatchObject({ coinsAwarded: 0, balance: 1 });
    expect(await coins(u.id)).toBe(1);
  });
  it("a different question still earns a coin", async () => {
    const u = await signIn("learner");
    const a = await (await post({ questionId: q.id, answerKey: q.correct, token: await serve(u.id) })).json();
    const b = await (await post({ questionId: other.id, answerKey: other.correct, token: await serve(u.id, other.id) })).json();
    expect(a).toMatchObject({ coinsAwarded: 1, balance: 1 });
    expect(b).toMatchObject({ coinsAwarded: 1, balance: 2 });
    expect(await coins(u.id)).toBe(2);
  });
  it("another learner earns their own coin for the same question", async () => {
    const u1 = await signIn("learner");
    await post({ questionId: q.id, answerKey: q.correct, token: await serve(u1.id) });
    const u2 = await signIn("learner");
    const b = await (await post({ questionId: q.id, answerKey: q.correct, token: await serve(u2.id) })).json();
    expect(b).toMatchObject({ coinsAwarded: 1, balance: 1 });
  });
  it("an unknown, foreign or expired token is still 409", async () => {
    const u = await signIn("learner");
    expect((await post({ questionId: q.id, answerKey: q.correct, token: crypto.randomUUID() })).status).toBe(409);
    const expired = crypto.randomUUID();
    await db().prepare("INSERT INTO quiz_served(token,user_id,question_id,expires_at) VALUES(?,?,?,datetime('now','-1 minutes'))").bind(expired, u.id, q.id).run();
    expect((await post({ questionId: q.id, answerKey: q.correct, token: expired })).status).toBe(409);
    expect(await coins(u.id)).toBe(0);
  });
  it("the database refuses a second FIRST_CORRECT row for the same user and question", async () => {
    const u = await signIn("learner");
    const ins = (id: string) => db().prepare("INSERT INTO point_ledger(id,user_id,question_id,kind,delta,attempt_id) VALUES(?,?,?,'FIRST_CORRECT',1,'a')").bind(id, u.id, q.id).run();
    await ins("l1");
    await expect(ins("l2")).rejects.toThrow(/UNIQUE/i);
  });
});
