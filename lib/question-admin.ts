/**
 * Question bank admin (NOOR-ADM-03, matrix A12, PLAN N-22). Table quiz_questions (db/schema.ts).
 * Statuses: DRAFT (new, or an APPROVED question that was edited), NEEDS_CHANGES (may be edited), APPROVED, RETIRED.
 * Only APPROVED rows reach learners (approvedQuestions below is the only way the quiz routes read this table).
 * Nothing is ever deleted: retire sets RETIRED. Every write is one batch with its audit row (runAudited), so no audit row, no change.
 * Supported types: choice, boolean, ordering. "matching" needs a targets column the table does not have, so it is refused here.
 * Approval needs the quiz.approve permission (route) and, when 2 or more active people hold it, a different person than the last editor
 * (taken from the audit rows QUESTION_CREATED and QUESTION_EDITED; the table has no editor column). With one approver the rule is lifted
 * and the audit row says mode single_approver (default taken, owner may change).
 * shortcut: approve and edit read the row, then write in a batch guarded by the status; two admins acting in the same moment can both
 * leave an audit row while only one change applies. Upgrade with an integer-overflow guard like lib/admin-requests.ts if that matters.
 */
import { z } from "zod";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";
import type { TrialQuestion } from "@/lib/quiz-bank";
import { ROLES, ROLE_BUNDLES } from "@/lib/rbac";

export const LEVELS = ["سهل", "متوسط", "متقدم"] as const;
export const TYPES = ["choice", "boolean", "ordering"] as const;
export const STATUSES = ["DRAFT", "NEEDS_CHANGES", "APPROVED", "RETIRED"] as const;
export const PAGE_SIZE = 25;

const text = (min: number, max: number) => z.string().trim().min(min).max(max)
  .refine((s) => !/[<>]/.test(s), "NO_TAGS")
  .refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s), "NO_CONTROL");

const option = z.object({ key: z.string().regex(/^[a-z0-9]{1,8}$/), label: text(1, 200) });

/** The editable fields. Unknown fields (role, status, id ...) are dropped by zod, never stored. */
export const fieldsSchema = z.object({
  level: z.enum(LEVELS),
  type: z.enum(TYPES),
  question: text(5, 500),
  options: z.array(option).min(2).max(8),
  correctKey: z.string().trim().min(1).max(60),
  hint: text(0, 300).default(""),
  explanation: text(1, 1000),
  sourceUrl: z.string().trim().max(500).refine((u) => { try { return new URL(u).protocol === "https:"; } catch { return false; } }, "HTTPS_URL_REQUIRED"),
}).superRefine((f, ctx) => {
  const keys = f.options.map((o) => o.key);
  const bad = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
  if (new Set(keys).size !== keys.length) bad("DUPLICATE_OPTION_KEY", "options");
  if (f.type === "boolean" && f.options.length !== 2) bad("BOOLEAN_NEEDS_TWO_OPTIONS", "options");
  if (f.type === "ordering") {
    const order = f.correctKey.split(",");
    if (order.length !== keys.length || new Set(order).size !== order.length || !order.every((k) => keys.includes(k))) bad("ORDER_MUST_LIST_EVERY_OPTION_ONCE", "correctKey");
  } else if (!keys.includes(f.correctKey)) bad("CORRECT_KEY_NOT_IN_OPTIONS", "correctKey");
});
export type Fields = z.infer<typeof fieldsSchema>;

export type Actor = { userId: string; role: string };
type Fail = { ok: false; error: string; status: number };
type Row = {
  id: string; locale: string; question: string; type: string; options_json: string; correct_key: string; hint: string; explanation: string;
  source_url: string; level: string; status: string; reviewed_by: string | null; created_at: string | null;
};
const COLUMNS = "id,locale,question,type,options_json,correct_key,hint,explanation,source_url,level,status,reviewed_by,created_at";

const parseOptions = (raw: string): { key: string; label: string }[] | null => {
  try { const v = JSON.parse(raw); return Array.isArray(v) && v.every((o) => typeof o?.key === "string" && typeof o?.label === "string") ? v : null; } catch { return null; }
};

const view = (r: Row) => ({
  id: r.id, level: r.level, type: r.type, question: r.question, options: parseOptions(r.options_json) ?? [], correctKey: r.correct_key,
  hint: r.hint, explanation: r.explanation, sourceUrl: r.source_url, status: r.status, reviewedBy: r.reviewed_by, createdAt: r.created_at,
});
export type QuestionView = ReturnType<typeof view>;

/** Paged list, newest first. */
export async function listQuestions(db: D1Database, f: { status?: string; level?: string; page: number }) {
  const where: string[] = [], args: (string | number)[] = [];
  if (f.status) { where.push("status=?"); args.push(f.status); }
  if (f.level) { where.push("level=?"); args.push(f.level); }
  const w = where.length ? " WHERE " + where.join(" AND ") : "";
  const rows = (await db.prepare(`SELECT ${COLUMNS} FROM quiz_questions${w} ORDER BY created_at DESC, id LIMIT ? OFFSET ?`).bind(...args, PAGE_SIZE, (f.page - 1) * PAGE_SIZE).all<Row>()).results;
  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM quiz_questions${w}`).bind(...args).first<{ n: number }>())?.n ?? 0;
  const counts = (await db.prepare("SELECT status AS k, COUNT(*) AS n FROM quiz_questions GROUP BY status").all<{ k: string; n: number }>()).results;
  return { questions: rows.map(view), total: Number(total), page: f.page, pageSize: PAGE_SIZE, counts: Object.fromEntries(counts.map((c) => [c.k, Number(c.n)])) };
}

/** What learners may get: APPROVED rows only, in the shape of the trial bank. A row with unreadable options is skipped. */
export async function approvedQuestions(db: D1Database): Promise<TrialQuestion[]> {
  try {
    const rows = (await db.prepare(`SELECT ${COLUMNS} FROM quiz_questions WHERE status='APPROVED' AND locale='ar'`).all<Row>()).results;
    return rows.flatMap((r) => {
      const options = parseOptions(r.options_json);
      if (!options || !(LEVELS as readonly string[]).includes(r.level) || !(TYPES as readonly string[]).includes(r.type)) return [];
      return [{ id: r.id, level: r.level as TrialQuestion["level"], type: r.type as TrialQuestion["type"], prompt: r.question, options, correct: r.correct_key, hint: r.hint, explanation: r.explanation, source: r.source_url }];
    });
  } catch { return []; } // a missing table or a read error means no extra questions, never a broken quiz
}

const getRow = (db: D1Database, id: string) => db.prepare(`SELECT ${COLUMNS} FROM quiz_questions WHERE id=?`).bind(id).first<Row>();

export async function createQuestion(db: D1Database, actor: Actor, source: string, f: Fields): Promise<{ ok: true; id: string } | Fail> {
  const id = "q-" + crypto.randomUUID();
  const done = await runAudited(db, async () => [
    db.prepare("INSERT INTO quiz_questions(id,locale,question,type,options_json,correct_key,hint,explanation,source_url,level,status) VALUES(?,?,?,?,?,?,?,?,?,?,'DRAFT')")
      .bind(id, "ar", f.question, f.type, JSON.stringify(f.options), f.correctKey, f.hint, f.explanation, f.sourceUrl, f.level),
    await auditStatement(db, { actorId: actor.userId, actorRole: actor.role, action: "QUESTION_CREATED", targetId: id, detail: { level: f.level, type: f.type }, source }),
  ]);
  return done ? { ok: true, id } : { ok: false, error: AUDIT_UNAVAILABLE, status: 503 };
}

/** Edit a DRAFT or NEEDS_CHANGES question. An APPROVED one goes back to DRAFT and loses its approver. RETIRED cannot be edited. */
export async function editQuestion(db: D1Database, actor: Actor, source: string, id: string, f: Fields): Promise<{ ok: true; status: string } | Fail> {
  const row = await getRow(db, id);
  if (!row) return { ok: false, error: "NOT_FOUND", status: 404 };
  if (row.status === "RETIRED") return { ok: false, error: "QUESTION_RETIRED", status: 409 };
  const old = view(row);
  const changed: string[] = (["level", "type", "question", "correctKey", "hint", "explanation", "sourceUrl"] as const).filter((k) => old[k] !== f[k]);
  if (JSON.stringify(old.options) !== JSON.stringify(f.options)) changed.push("options");
  const done = await runAudited(db, async () => [
    db.prepare("UPDATE quiz_questions SET level=?,type=?,question=?,options_json=?,correct_key=?,hint=?,explanation=?,source_url=?,status='DRAFT',reviewed_by=NULL WHERE id=? AND status IN ('DRAFT','NEEDS_CHANGES','APPROVED')")
      .bind(f.level, f.type, f.question, JSON.stringify(f.options), f.correctKey, f.hint, f.explanation, f.sourceUrl, id),
    await auditStatement(db, { actorId: actor.userId, actorRole: actor.role, action: "QUESTION_EDITED", targetId: id, detail: { from: row.status, to: "DRAFT", fields: changed.join(",") }, source }),
  ]);
  return done ? { ok: true, status: "DRAFT" } : { ok: false, error: AUDIT_UNAVAILABLE, status: 503 };
}

/** Retire: the row stays, learners stop getting it. */
export async function retireQuestion(db: D1Database, actor: Actor, source: string, id: string): Promise<{ ok: true } | Fail> {
  const row = await getRow(db, id);
  if (!row) return { ok: false, error: "NOT_FOUND", status: 404 };
  if (row.status === "RETIRED") return { ok: false, error: "ALREADY_RETIRED", status: 409 };
  const done = await runAudited(db, async () => [
    db.prepare("UPDATE quiz_questions SET status='RETIRED' WHERE id=? AND status<>'RETIRED'").bind(id),
    await auditStatement(db, { actorId: actor.userId, actorRole: actor.role, action: "QUESTION_RETIRED", targetId: id, detail: { from: row.status }, source }),
  ]);
  return done ? { ok: true } : { ok: false, error: AUDIT_UNAVAILABLE, status: 503 };
}

/** DRAFT to APPROVED. The caller holds quiz.approve (checked by the route). */
export async function approveQuestion(db: D1Database, actor: Actor, source: string, id: string): Promise<{ ok: true } | Fail> {
  const row = await getRow(db, id);
  if (!row) return { ok: false, error: "NOT_FOUND", status: 404 };
  if (row.status !== "DRAFT") return { ok: false, error: "NOT_DRAFT", status: 409 };
  let mode = "second_person";
  const last = await db.prepare("SELECT actor_id FROM audit_events WHERE target_id=? AND action IN ('QUESTION_CREATED','QUESTION_EDITED') ORDER BY rowid DESC LIMIT 1")
    .bind(id).first<{ actor_id: string }>();
  if (last?.actor_id === actor.userId) {
    const roles = ROLES.filter((r) => ROLE_BUNDLES[r].includes("quiz.approve"));
    const n = (await db.prepare(`SELECT COUNT(*) AS n FROM users WHERE suspended_at IS NULL AND role IN (${roles.map(() => "?").join(",")})`).bind(...roles).first<{ n: number }>())?.n ?? 0;
    if (Number(n) > 1) return { ok: false, error: "SELF_APPROVAL_REFUSED", status: 403 };
    mode = "single_approver";
  }
  const done = await runAudited(db, async () => [
    db.prepare("UPDATE quiz_questions SET status='APPROVED',reviewed_by=? WHERE id=? AND status='DRAFT'").bind(actor.userId, id),
    await auditStatement(db, { actorId: actor.userId, actorRole: actor.role, action: "QUESTION_APPROVED", targetId: id, detail: { from: "DRAFT", mode }, source }),
  ]);
  return done ? { ok: true } : { ok: false, error: AUDIT_UNAVAILABLE, status: 503 };
}
