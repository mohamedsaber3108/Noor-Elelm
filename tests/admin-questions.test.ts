import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GET, POST, PUT } from "@/app/api/admin/questions/route";
import { POST as answer } from "@/app/api/quiz/answer/route";
import { GET as next } from "@/app/api/quiz/next/route";
import { ADMIN_NAV, visibleNav } from "@/lib/admin-shell";
import { approvedQuestions } from "@/lib/question-admin";
import { can } from "@/lib/rbac";
import { isKnownRoute } from "@/lib/routes";
import { EVIL, call, count, db, signIn } from "./helpers";
import { env } from "cloudflare:workers";

const URL_ = "/api/admin/questions";
const valid = {
  level: "سهل", type: "choice", question: "ما أول سورة في ترتيب المصحف؟", hint: "", explanation: "الفاتحة هي السورة الأولى.", sourceUrl: "https://quran.com/1",
  options: [{ key: "a", label: "الفاتحة" }, { key: "b", label: "البقرة" }], correctKey: "a",
};
const get = (qs = "") => GET(call("GET", URL_ + qs) as never);
const post = (body: unknown, o = {}) => POST(call("POST", URL_, body, o) as never);
const put = (body: unknown, o = {}) => PUT(call("PUT", URL_, body, o) as never);
const create = async (over: object = {}) => (await (await post({ ...valid, ...over })).json()).id as string;
const D = () => env.DB as unknown as D1Database;
const status = async (id: string) => (await db().prepare("SELECT status, reviewed_by FROM quiz_questions WHERE id=?").bind(id).first<{ status: string; reviewed_by: string | null }>());
const audits = async () => (await db().prepare("SELECT action,target_id,actor_id,detail_json FROM audit_events WHERE action LIKE 'QUESTION_%' ORDER BY seq").all<Record<string, string>>()).results;

describe("access", () => {
  it("anonymous and learner get 403 ADMIN_ACCESS_REQUIRED on GET, POST and PUT, and nothing is created", async () => {
    for (const who of ["anonymous", "learner"]) {
      if (who === "learner") await signIn("learner");
      for (const res of [await get(), await post(valid), await put({ id: "x", action: "retire" })]) {
        expect(res.status, who).toBe(403);
        expect((await res.json()).error, who).toBe("ADMIN_ACCESS_REQUIRED");
      }
    }
    expect(await count("SELECT COUNT(*) AS n FROM quiz_questions")).toBe(0);
  });
  it("a refused learner leaves an ADMIN_DENIED audit row", async () => {
    const u = await signIn("learner");
    await post(valid);
    const row = await db().prepare("SELECT actor_id,target_id FROM audit_events WHERE action='ADMIN_DENIED'").first<{ actor_id: string; target_id: string }>();
    expect(row).toEqual({ actor_id: u.id, target_id: "POST " + URL_ });
  });
  it("a cross-origin write is refused with 403 BAD_ORIGIN", async () => {
    await signIn("admin");
    const res = await post(valid, EVIL);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("BAD_ORIGIN");
    expect(await count("SELECT COUNT(*) AS n FROM quiz_questions")).toBe(0);
  });
  it("GET is no-store and lists with counts and the approve flag", async () => {
    await signIn("admin");
    await create();
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const j = await res.json();
    expect(j).toMatchObject({ total: 1, page: 1, pageSize: 25, counts: { DRAFT: 1 }, can: { approve: true } });
    expect(j.questions[0]).toMatchObject({ status: "DRAFT", level: "سهل", correctKey: "a" });
    expect((await (await get("?status=APPROVED")).json()).total).toBe(0);
    expect((await get("?status=NOPE")).status).toBe(400);
    expect((await get("?level=x")).status).toBe(400);
  });
});

describe("create validation", () => {
  it("creates a DRAFT and ignores status, reviewer and id fields in the body", async () => {
    await signIn("admin");
    const res = await post({ ...valid, status: "APPROVED", reviewed_by: "someone", id: "t01", reviewedBy: "x" });
    expect(res.status).toBe(201);
    const id = (await res.json()).id as string;
    expect(id).not.toBe("t01");
    expect(await status(id)).toEqual({ status: "DRAFT", reviewed_by: null });
  });
  it("rejects bad options, answers, links and fields with 400 INVALID_QUESTION and stores nothing", async () => {
    await signIn("admin");
    const two = valid.options;
    const bad: object[] = [
      { correctKey: "z" },
      { options: [{ key: "a", label: "x" }, { key: "a", label: "y" }], correctKey: "a" },
      { options: [{ key: "a", label: "x" }], correctKey: "a" },
      { options: [{ key: "A!", label: "x" }, { key: "b", label: "y" }] },
      { options: [{ key: "a", label: "" }, { key: "b", label: "y" }] },
      { options: "a,b" },
      { type: "boolean", options: [...two, { key: "c", label: "ج" }] },
      { type: "ordering", correctKey: "a" },
      { type: "ordering", correctKey: "a,a" },
      { type: "matching" },
      { level: "صعب" },
      { question: "قصير" },
      { question: "<b>ما أول سورة؟</b>" },
      { explanation: "" },
      { sourceUrl: "http://quran.com/1" },
      { sourceUrl: "javascript:alert(1)" },
      { sourceUrl: "not a url" },
    ];
    for (const b of bad) {
      const res = await post({ ...valid, ...b });
      expect(res.status, JSON.stringify(b)).toBe(400);
      expect((await res.json()).error).toBe("INVALID_QUESTION");
    }
    expect((await post("{not json")).status).toBe(400);
    expect(await count("SELECT COUNT(*) AS n FROM quiz_questions")).toBe(0);
  });
  it("accepts an ordering question whose correct order lists every option once", async () => {
    await signIn("admin");
    const res = await post({ ...valid, type: "ordering", options: [{ key: "a", label: "١" }, { key: "b", label: "٢" }, { key: "c", label: "٣" }], correctKey: "a,b,c" });
    expect(res.status).toBe(201);
  });
});

describe("approve, edit, retire", () => {
  it("approve needs quiz.approve: a reviewer can draft but gets 403 APPROVE_PERMISSION_REQUIRED", async () => {
    const r = await signIn("reviewer");
    const id = await create();
    expect(id).toBeTruthy();
    const res = await put({ id, action: "approve" });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("APPROVE_PERMISSION_REQUIRED");
    expect((await status(id))?.status).toBe("DRAFT");
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action='ADMIN_DENIED' AND actor_id=?", r.id)).toBe(1);
    const a = await signIn("admin");
    expect((await put({ id, action: "approve" })).status).toBe(200);
    expect(await status(id)).toEqual({ status: "APPROVED", reviewed_by: a.id });
  });
  it("a role without quiz.manage cannot even list; the catalogue gives approve to admin only", () => {
    expect(can("learner", "quiz.manage")).toBe(false);
    expect(can("reviewer", "quiz.manage")).toBe(true);
    expect(can("reviewer", "quiz.approve")).toBe(false);
    expect(can("admin", "quiz.approve")).toBe(true);
  });
  it("only a DRAFT can be approved; an unknown id is 404", async () => {
    await signIn("admin");
    const id = await create();
    await put({ id, action: "approve" });
    const again = await put({ id, action: "approve" });
    expect(again.status).toBe(409);
    expect((await again.json()).error).toBe("NOT_DRAFT");
    expect((await put({ id: "nope", action: "approve" })).status).toBe(404);
  });
  it("with two approvers, the last editor cannot approve their own question; another admin can", async () => {
    await signIn("admin");
    const id = await create();
    const res = await put({ id, action: "approve" });
    expect(res.status).toBe(200); // only one admin exists yet: single approver rule
    await signIn("admin"); // a second admin exists now
    const id2 = await create();
    const refused = await put({ id: id2, action: "approve" });
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toBe("SELF_APPROVAL_REFUSED");
    expect((await status(id2))?.status).toBe("DRAFT");
    await signIn("admin"); // a third admin, not the editor
    expect((await put({ id: id2, action: "approve" })).status).toBe(200);
  });
  it("editing an APPROVED question sends it back to DRAFT, clears the approver and removes it from learners", async () => {
    await signIn("admin");
    const id = await create();
    await put({ id, action: "approve" });
    expect((await approvedQuestions(D())).map((q) => q.id)).toContain(id);
    const res = await put({ id, action: "edit", ...valid, question: "ما أول سورة في المصحف الشريف؟" });
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("DRAFT");
    expect(await status(id)).toEqual({ status: "DRAFT", reviewed_by: null });
    expect((await approvedQuestions(D())).map((q) => q.id)).not.toContain(id);
    const edited = (await audits()).find((a) => a.action === "QUESTION_EDITED")!;
    expect(JSON.parse(edited.detail_json)).toEqual({ from: "APPROVED", to: "DRAFT", fields: "question" });
  });
  it("an edit with bad fields is refused and changes nothing", async () => {
    await signIn("admin");
    const id = await create();
    expect((await put({ id, action: "edit", ...valid, correctKey: "z" })).status).toBe(400);
    expect((await db().prepare("SELECT question FROM quiz_questions WHERE id=?").bind(id).first<{ question: string }>())?.question).toBe(valid.question);
  });
  it("retire keeps the row, stops learners getting it, and a retired question cannot be edited or retired again", async () => {
    await signIn("admin");
    const id = await create();
    await put({ id, action: "approve" });
    const res = await put({ id, action: "retire" });
    expect(res.status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM quiz_questions WHERE id=?", id)).toBe(1);
    expect((await status(id))?.status).toBe("RETIRED");
    expect((await approvedQuestions(D())).map((q) => q.id)).not.toContain(id);
    expect((await put({ id, action: "retire" })).status).toBe(409);
    const edit = await put({ id, action: "edit", ...valid });
    expect(edit.status).toBe(409);
    expect((await edit.json()).error).toBe("QUESTION_RETIRED");
  });
  it("there is no delete: DELETE is not exported", async () => {
    const mod = await import("@/app/api/admin/questions/route");
    expect(Object.keys(mod).sort()).toEqual(["GET", "POST", "PUT"]);
  });
});

describe("audit", () => {
  it("every write leaves one audit row with the actor, in order", async () => {
    const a = await signIn("admin");
    const id = await create();
    await put({ id, action: "edit", ...valid, hint: "تلميح" });
    await put({ id, action: "approve" });
    await put({ id, action: "retire" });
    const rows = await audits();
    expect(rows.map((r) => r.action)).toEqual(["QUESTION_CREATED", "QUESTION_EDITED", "QUESTION_APPROVED", "QUESTION_RETIRED"]);
    for (const r of rows) { expect(r.target_id).toBe(id); expect(r.actor_id).toBe(a.id); }
    expect(JSON.parse(rows[2].detail_json)).toEqual({ from: "DRAFT", mode: "single_approver" });
  });
  it("a refused write leaves no QUESTION row", async () => {
    await signIn("admin");
    await post({ ...valid, correctKey: "z" });
    expect(await audits()).toEqual([]);
  });
  it("if the audit row cannot be written the change is not applied", async () => {
    await signIn("admin");
    await db().prepare("CREATE TRIGGER test_audit_down BEFORE INSERT ON audit_events WHEN NEW.action='QUESTION_CREATED' BEGIN SELECT RAISE(ABORT, 'AUDIT_DOWN'); END").run();
    const res = await post(valid);
    expect(res.status).toBe(503);
    expect(await count("SELECT COUNT(*) AS n FROM quiz_questions")).toBe(0);
  });
});

describe("only APPROVED questions reach learners", () => {
  const serve = async (userId: string, questionId: string) => {
    const token = crypto.randomUUID();
    await db().prepare("INSERT INTO quiz_served(token,user_id,question_id,expires_at) VALUES(?,?,?,datetime('now','+15 minutes'))").bind(token, userId, questionId).run();
    return token;
  };
  it("a DRAFT is never served by /api/quiz/next and cannot be answered", async () => {
    await signIn("admin");
    const id = await create();
    const learner = await signIn("learner");
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) seen.add((await (await next(call("GET", "/api/quiz/next?level=" + encodeURIComponent("سهل")))).json()).question.id);
    expect(seen.has(id)).toBe(false);
    const res = await answer(call("POST", "/api/quiz/answer", { questionId: id, answerKey: "a", token: await serve(learner.id, id) }));
    expect(res.status).toBe(400);
    expect(await count("SELECT COUNT(*) AS n FROM point_ledger WHERE user_id=?", learner.id)).toBe(0);
  });
  it("an APPROVED question is served and earns a coin; once retired it is gone", async () => {
    await signIn("admin");
    const id = await create();
    await put({ id, action: "approve" });
    const learner = await signIn("learner");
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) seen.add((await (await next(call("GET", "/api/quiz/next?level=" + encodeURIComponent("سهل")))).json()).question.id);
    expect(seen.has(id)).toBe(true);
    const ok = await (await answer(call("POST", "/api/quiz/answer", { questionId: id, answerKey: "a", token: await serve(learner.id, id) }))).json();
    expect(ok).toMatchObject({ correct: true, balance: 1 });
    await signIn("admin");
    await put({ id, action: "retire" });
    await signIn("learner");
    const gone = await answer(call("POST", "/api/quiz/answer", { questionId: id, answerKey: "a", token: crypto.randomUUID() }));
    expect(gone.status).toBe(400);
  });
  it("the next route reads questions only through approvedQuestions", () => {
    const src = readFileSync(new URL("../app/api/quiz/next/route.ts", import.meta.url), "utf8");
    expect(src).toContain("approvedQuestions(db)");
    expect(src).not.toContain("FROM quiz_questions");
  });
});

describe("page, nav and route", () => {
  it("/admin/questions is a known route, in the route chain and in the nav for staff with quiz.manage", () => {
    expect(isKnownRoute(["admin", "questions"])).toBe(true);
    expect(readFileSync(new URL("../components/experience.tsx", import.meta.url), "utf8")).toContain("path==='/admin/questions'");
    expect(ADMIN_NAV.find((i) => i.href === "/admin/questions")?.permission).toBe("quiz.manage");
    expect(visibleNav("admin").map((i) => i.href)).toContain("/admin/questions");
    expect(visibleNav("reviewer").map((i) => i.href)).toContain("/admin/questions");
    expect(visibleNav("learner")).toEqual([]);
  });
  it("the page uses AdminShell and AdminState and has Arabic labels only", () => {
    const src = readFileSync(new URL("../components/admin-questions.tsx", import.meta.url), "utf8");
    expect(src).toContain("<AdminShell>");
    expect(src).toContain("<AdminState");
    expect(ADMIN_NAV.find((i) => i.href === "/admin/questions")!.label).not.toMatch(/[A-Za-z]/);
  });
});
