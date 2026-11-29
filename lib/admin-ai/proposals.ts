/**
 * Admin AI proposals (NOOR-ADM-AI-02, contract $defs/proposal and confirmRequest).
 * A write tool call is stored here by run() and does nothing until the SAME admin confirms it, once, before it expires.
 * Statuses: pending, confirmed, rejected (the panel's "Cancel"), expired, failed.
 *
 * Confirm re-checks, in this order: kill switch, owner, tool and permission, status and expiry, args_hash (the one the admin saw must
 * equal the stored one and the hash of the stored args), the args schema. Then ONE batch: guard (the proposal is still pending, mine and
 * unexpired), mark confirmed, the tool's effects (their own guard first), audit row. A guard that fails stops the whole batch, so parallel
 * confirms run the effect once, and a target that changed since the preview is never changed unseen.
 * Needs-step-up proposals are refused with step_up_required: no current tool needs it (contract: write = no step-up), so the
 * password flow is not built; a future money or destructive tool must add it here before it can be confirmed.
 * Every proposal, confirm and reject writes an audit row with source "ai" and the ai_run_id of the proposal.
 */
import { auditStatement, runAudited } from "@/lib/audit";
import { getTool, type ToolContext } from "./registry";

export const PROPOSAL_TTL_MS = 10 * 60 * 1000; // contract limits.proposalTtlMinutes

type Row = {
  id: string; admin_id: string; role: string; tool: string; kind: string; args_json: string; args_hash: string; diff_preview_json: string;
  status: string; needs_step_up: number; created_at: number; expires_at: number; confirmed_at: number | null; result_json: string | null; ai_run_id: string;
};
const COLUMNS = "id,admin_id,role,tool,kind,args_json,args_hash,diff_preview_json,status,needs_step_up,created_at,expires_at,confirmed_at,result_json,ai_run_id";
const iso = (ms: number) => new Date(ms).toISOString();

/** JSON with object keys sorted at every level, so the same args always give the same text. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson((v as Record<string, unknown>)[k])).join(",") + "}";
  return JSON.stringify(v);
}
/** Contract format: "sha256:" and 64 hex characters. */
export async function argsHash(args: unknown): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJson(args)));
  return "sha256:" + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The contract's proposal object. A pending proposal past its time is shown as expired. */
export function toProposal(r: Row, now: number) {
  const status = r.status === "pending" && r.expires_at <= now ? "expired" : r.status;
  return {
    id: r.id, admin_id: r.admin_id, role: r.role, tool: r.tool, kind: r.kind, args_json: JSON.parse(r.args_json) as Record<string, unknown>, args_hash: r.args_hash,
    diff_preview: JSON.parse(r.diff_preview_json) as Record<string, unknown>, status, needs_step_up: r.needs_step_up === 1,
    created_at: iso(r.created_at), expires_at: iso(r.expires_at), confirmed_at: r.confirmed_at == null ? null : iso(r.confirmed_at),
    result_json: r.result_json == null ? null : (JSON.parse(r.result_json) as Record<string, unknown>), ai_run_id: r.ai_run_id,
  };
}
export type Proposal = ReturnType<typeof toProposal>;

export type Who = { userId: string; role: string };
export type ProposalError = {
  ok: false; status: number; error: "forbidden" | "proposal_expired" | "proposal_altered" | "invalid_args" | "step_up_required" | "ai_disabled" | "unknown_tool" | "failed";
  message: string;
};
const fail = (status: number, error: ProposalError["error"], message: string): ProposalError => ({ ok: false, status, error, message });

/** Stores a pending proposal and the audit row of the tool call (outcome "proposed") in one batch. */
export async function createProposal(
  db: D1Database, who: Who, tool: { name: string; kind: string; needs_step_up: boolean }, args: Record<string, unknown>,
  diff: Record<string, unknown>, summary: string, runId: string, now: number,
): Promise<{ ok: true; proposal: Proposal } | { ok: false }> {
  const id = crypto.randomUUID(), hash = await argsHash(args);
  const preview = { summary, ...diff };
  const ok = await runAudited(db, async () => [
    db.prepare("INSERT INTO admin_ai_proposals(id,admin_id,role,tool,kind,args_json,args_hash,diff_preview_json,status,needs_step_up,created_at,expires_at,ai_run_id) VALUES(?,?,?,?,?,?,?,?,'pending',?,?,?,?)")
      .bind(id, who.userId, who.role, tool.name, tool.kind, JSON.stringify(args), hash, JSON.stringify(preview), tool.needs_step_up ? 1 : 0, now, now + PROPOSAL_TTL_MS, runId),
    await auditStatement(db, {
      actorId: who.userId, actorRole: who.role, action: "AI_TOOL_CALL", targetId: tool.name, result: "success", source: "ai",
      detail: { ai_run_id: runId, outcome: "proposed", proposal_id: id, args_digest: hash },
    }),
  ]);
  if (!ok) return { ok: false };
  const row = await db.prepare(`SELECT ${COLUMNS} FROM admin_ai_proposals WHERE id=?`).bind(id).first<Row>();
  return row ? { ok: true, proposal: toProposal(row, now) } : { ok: false };
}

/** The caller's own proposals, newest first (at most 20). Other admins' proposals are never listed. */
export async function listProposals(db: D1Database, adminId: string, now: number): Promise<Proposal[]> {
  const rows = (await db.prepare(`SELECT ${COLUMNS} FROM admin_ai_proposals WHERE admin_id=? ORDER BY created_at DESC, id LIMIT 20`).bind(adminId).all<Row>()).results;
  return rows.map((r) => toProposal(r, now));
}

const audit = (db: D1Database, who: Who, action: string, p: Row, extra: Record<string, string | number | null> = {}) =>
  auditStatement(db, { actorId: who.userId, actorRole: who.role, action, targetId: p.id, source: "ai", detail: { ai_run_id: p.ai_run_id, tool: p.tool, args_digest: p.args_hash, ...extra } });

const stillPending = (db: D1Database, id: string, adminId: string, now: number) =>
  db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM admin_ai_proposals WHERE id=? AND admin_id=? AND status='pending' AND expires_at>?) THEN 1 ELSE abs(-9223372036854775808) END AS ok")
    .bind(id, adminId, now);

/** Confirm one proposal. `sentHash` is the args_hash the admin saw in the panel. */
export async function confirmProposal(
  ctx: ToolContext, who: Who, id: string, sentHash: string, mayUse: (toolName: string) => boolean,
): Promise<{ ok: true; proposal: Proposal } | ProposalError> {
  const { db, now } = ctx;
  const p = await db.prepare(`SELECT ${COLUMNS} FROM admin_ai_proposals WHERE id=?`).bind(id).first<Row>();
  // Someone else's proposal is refused like one that does not exist for you: forbidden, and nothing about it is shown.
  if (!p || p.admin_id !== who.userId) return fail(403, "forbidden", "هذا الاقتراح ليس لك.");
  const tool = getTool(p.tool);
  if (!tool || !tool.effects) return fail(400, "unknown_tool", "هذه الأداة غير موجودة.");
  if (!mayUse(p.tool)) return fail(403, "forbidden", "ليست لديك صلاحية لهذه الأداة.");
  if (p.status !== "pending") return fail(409, "proposal_expired", "استُخدم هذا الاقتراح أو أُلغي. اطلب اقتراحًا جديدًا.");
  if (p.expires_at <= now) {
    await db.prepare("UPDATE admin_ai_proposals SET status='expired' WHERE id=? AND status='pending'").bind(id).run();
    try { await runAudited(db, async () => [await audit(db, who, "AI_PROPOSAL_EXPIRED", p)]); } catch { /* the refusal stands */ }
    return fail(410, "proposal_expired", "انتهت مدة هذا الاقتراح (١٠ دقائق). اطلب اقتراحًا جديدًا.");
  }
  if (p.needs_step_up === 1) return fail(401, "step_up_required", "هذا الاقتراح يحتاج تأكيد كلمة المرور، وهذه الميزة غير متاحة بعد.");
  // The hash the admin saw, the hash on file and the hash of the stored args must be the same, or the args changed after the preview.
  const args = JSON.parse(p.args_json) as Record<string, unknown>;
  if (sentHash !== p.args_hash || (await argsHash(args)) !== p.args_hash) return fail(409, "proposal_altered", "تغيّرت مدخلات الاقتراح بعد أن عرضتَه. اطلب اقتراحًا جديدًا.");
  const valid = tool.validator.safeParse(args);
  if (!valid.success) return fail(400, "invalid_args", "مدخلات الأداة غير صالحة.");

  try {
    const done = await runAudited(db, async () => [
      stillPending(db, id, who.userId, now),
      db.prepare("UPDATE admin_ai_proposals SET status='confirmed',confirmed_at=?,result_json=? WHERE id=? AND status='pending'")
        .bind(now, JSON.stringify({ executed: true, tool: p.tool }), id),
      ...tool.effects!(ctx, valid.data, { proposalId: id, adminId: who.userId }),
      await audit(db, who, "AI_PROPOSAL_CONFIRMED", p),
    ]);
    if (!done) return fail(500, "failed", "تعذر تسجيل العملية في سجل التدقيق. لم يتغير شيء.");
  } catch (e) {
    if (!/integer overflow/i.test(String(e instanceof Error ? e.message : e))) { console.error("admin ai confirm failed", p.tool, e); return fail(500, "failed", "تعذر تنفيذ الاقتراح. لم يتغير شيء."); }
    // A guard stopped the batch and nothing was applied. Which one? If the proposal is no longer pending it was used or cancelled at the same moment;
    // if it is still pending, the target changed after the preview.
    const now2 = await db.prepare("SELECT status,expires_at FROM admin_ai_proposals WHERE id=?").bind(id).first<{ status: string; expires_at: number }>();
    if (now2?.status === "pending" && now2.expires_at > now) return fail(409, "proposal_altered", "تغيّر الهدف بعد أن عرضتَ الاقتراح، فلم يُنفَّذ. اطلب اقتراحًا جديدًا.");
    return fail(409, "proposal_expired", "استُخدم هذا الاقتراح أو أُلغي. اطلب اقتراحًا جديدًا.");
  }
  const row = (await db.prepare(`SELECT ${COLUMNS} FROM admin_ai_proposals WHERE id=?`).bind(id).first<Row>())!;
  return { ok: true, proposal: toProposal(row, now) };
}

/** Cancel (contract "reject"): only the owner, only while pending. Nothing is executed. */
export async function rejectProposal(db: D1Database, who: Who, id: string, now: number): Promise<{ ok: true; proposal: Proposal } | ProposalError> {
  const p = await db.prepare(`SELECT ${COLUMNS} FROM admin_ai_proposals WHERE id=?`).bind(id).first<Row>();
  if (!p || p.admin_id !== who.userId) return fail(403, "forbidden", "هذا الاقتراح ليس لك.");
  if (p.status !== "pending") return fail(409, "proposal_expired", "استُخدم هذا الاقتراح أو أُلغي بالفعل.");
  try {
    const done = await runAudited(db, async () => [
      stillPending(db, id, who.userId, 0), // pending is enough to cancel; an expired one may still be cancelled
      db.prepare("UPDATE admin_ai_proposals SET status='rejected' WHERE id=? AND status='pending'").bind(id),
      await audit(db, who, "AI_PROPOSAL_REJECTED", p),
    ]);
    if (!done) return fail(500, "failed", "تعذر تسجيل العملية في سجل التدقيق. لم يتغير شيء.");
  } catch (e) {
    if (!/integer overflow/i.test(String(e instanceof Error ? e.message : e))) { console.error("admin ai reject failed", e); return fail(500, "failed", "تعذر إلغاء الاقتراح."); }
    return fail(409, "proposal_expired", "استُخدم هذا الاقتراح أو أُلغي بالفعل.");
  }
  const row = (await db.prepare(`SELECT ${COLUMNS} FROM admin_ai_proposals WHERE id=?`).bind(id).first<Row>())!;
  return { ok: true, proposal: toProposal(row, now) };
}
