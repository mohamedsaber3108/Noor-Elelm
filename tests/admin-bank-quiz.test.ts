import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { POST as answer } from "@/app/api/quiz/answer/route";
import { GET as next } from "@/app/api/quiz/next/route";
import { approveQuestion, createQuestion, listQuestions, type Fields } from "@/lib/question-admin";
import { call, count, db, signIn } from "./helpers";

// Follow-up of PR 35: a question made and approved through lib/question-admin.ts is served by /api/quiz/next and answered through
// /api/quiz/answer on the one-batch coin path (NOOR-U3-02): one coin, once.
const D = () => env.DB as unknown as D1Database;
const fields: Fields = {
  level: "سهل", type: "choice", question: "ما اسم السورة الأولى في ترتيب المصحف؟", hint: "", explanation: "الفاتحة هي السورة الأولى.", sourceUrl: "https://quran.com/1",
  options: [{ key: "a", label: "الفاتحة" }, { key: "b", label: "البقرة" }], correctKey: "a",
};
const level = encodeURIComponent("سهل");

async function approvedBankQuestion() {
  const admin = await signIn("admin");
  const actor = { userId: admin.id, role: "admin" };
  const made = await createQuestion(D(), actor, "test", fields);
  if (!made.ok) throw new Error("create failed: " + made.error);
  const digest = (await listQuestions(D(), { page: 1 })).questions.find((q) => q.id === made.id)!.digest;
  const ok = await approveQuestion(D(), actor, "test", made.id, digest);
  if (!ok.ok) throw new Error("approve failed: " + ok.error);
  return made.id;
}

/** Calls /api/quiz/next until the bank question comes up (1 in 6 per call; the hourly cap is 120 calls). */
async function serveUntil(id: string) {
  for (let i = 0; i < 110; i++) {
    const j = await (await next(call("GET", "/api/quiz/next?level=" + level))).json();
    if (j.question.id === id) return j as { question: { id: string; options: { key: string; label: string }[] }; token: string };
  }
  throw new Error("the approved bank question was never served");
}
const post = (body: unknown) => answer(call("POST", "/api/quiz/answer", body));

describe("an APPROVED admin-bank question in the quiz", () => {
  it("is served by /api/quiz/next without the answer or the explanation", async () => {
    const id = await approvedBankQuestion();
    await signIn("learner");
    const served = await serveUntil(id);
    expect(served.question.options.map((o) => o.label).sort()).toEqual(["البقرة", "الفاتحة"]);
    const text = JSON.stringify(served);
    expect(text).not.toContain("explanation");
    expect(text).not.toContain("correct");
    expect(text).not.toContain("الفاتحة هي السورة الأولى");
  });
  it("is answered on the one-batch path: the first right answer gives one coin, a repeat of the same token gives none", async () => {
    const id = await approvedBankQuestion();
    const learner = await signIn("learner");
    const { token } = await serveUntil(id);
    const first = await post({ questionId: id, answerKey: "a", token });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ correct: true, coinsAwarded: 1, balance: 1, correctKey: "a" });
    const again = await post({ questionId: id, answerKey: "a", token });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ correct: true, coinsAwarded: 0, balance: 1 });
    expect(await count("SELECT COUNT(*) AS n FROM point_ledger WHERE user_id=? AND question_id=?", learner.id, id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM quiz_attempts WHERE user_id=? AND question_id=?", learner.id, id)).toBe(1);
    expect((await db().prepare("SELECT attempt_id FROM quiz_served WHERE token=?").bind(token).first<{ attempt_id: string | null }>())?.attempt_id).toBeTruthy();
  });
  it("earns the coin only once per question even with a second token (the ledger is once per user and question)", async () => {
    const id = await approvedBankQuestion();
    const learner = await signIn("learner");
    const t1 = (await serveUntil(id)).token;
    const t2 = (await serveUntil(id)).token;
    const [a, b] = await Promise.all([t1, t2].map((token) => post({ questionId: id, answerKey: "a", token })));
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await Promise.all([a.json(), b.json()])).map((x) => x.coinsAwarded).sort()).toEqual([0, 1]);
    expect(await count("SELECT COUNT(*) AS n FROM point_ledger WHERE user_id=? AND question_id=?", learner.id, id)).toBe(1);
  });
  it("a wrong answer is recorded and earns nothing", async () => {
    const id = await approvedBankQuestion();
    const learner = await signIn("learner");
    const { token } = await serveUntil(id);
    expect(await (await post({ questionId: id, answerKey: "b", token })).json()).toMatchObject({ correct: false, coinsAwarded: 0, balance: 0 });
    expect(await count("SELECT COUNT(*) AS n FROM point_ledger WHERE user_id=?", learner.id)).toBe(0);
  });
});
