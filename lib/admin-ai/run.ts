/**
 * Runs one admin AI tool (NOOR-ADM-AI-01 reads, NOOR-ADM-AI-02 proposals). No model is called here: an admin drives the tools directly.
 * Order of the gates, each refusal is audited: kill switch, unknown tool, permission, input, (write tools: the target check), cap.
 * A read tool runs now. A write tool never runs here: it becomes a pending proposal (lib/admin-ai/proposals.ts) that the same admin confirms.
 * Every call writes one AI_TOOL_CALL audit row (source "ai"), allowed or refused.
 *
 * Caps (ADM-AI-02): one INSERT ... SELECT reserves a row in admin_ai_usage only while the admin has fewer than the daily cap (env
 * ADMIN_AI_DAILY_CALL_CAP, default 50, at most the contract's requestsPerDay 200) and fewer than the contract's requestsPer10Min (30) rows in
 * the last 10 minutes. Counting and inserting are one statement, so parallel calls cannot pass the cap. A reservation is given back when the
 * tool fails, so failed and refused calls do not use the cap.
 */
import { env } from "cloudflare:workers";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { getSetting } from "@/lib/settings";
import { createProposal, type Proposal } from "./proposals";
import { CONTRACT_VERSION, getTool, publicTool, rbacKey, TOOLS, type ContractTool, type RegistryTool } from "./registry";

export const AUDIT_ACTION = "AI_TOOL_CALL";
export const DEFAULT_DAILY_CAP = 50;
/** Contract limits.requestsPerDay and limits.requestsPer10Min. */
export const MAX_DAILY_CAP = 200;
export const REQUESTS_PER_10_MIN = 30;
const WINDOW_MS = 10 * 60 * 1000;

export type ErrorCode = "ai_disabled" | "forbidden" | "rate_limited" | "invalid_args" | "unknown_tool";
export type RunError = { ok: false; status: number; body: { error: ErrorCode; message: string; request_id: string; reset_at: string | null } };
export type ToolCall = {
  call_id: string; tool: string; kind: "read"; args: Record<string, unknown>; status: "ran"; result: Record<string, unknown>; source: string; proposal_id: null;
};
export type RunOk = { ok: true; status: 200; body: { ai_run_id: string; tool_call: ToolCall } };
/** A write tool: nothing changed, a pending proposal waits for the admin's confirm (contract toolCall status "proposed"). */
export type RunProposed = {
  ok: true; status: 201;
  body: { ai_run_id: string; tool_call: { call_id: string; tool: string; kind: "write"; args: Record<string, unknown>; status: "proposed"; result: null; proposal_id: string }; proposals: Proposal[] };
};
/** The tool broke or its audit row could not be written. Contract toolCall status "failed", HTTP 500. No result is returned. */
export type RunFailed = {
  ok: false; status: 500;
  body: { ai_run_id: string; message: string; tool_call: { call_id: string; tool: string; kind: string; args: Record<string, unknown>; status: "failed"; result: null; proposal_id: null } };
};
export type RunResult = RunOk | RunProposed | RunError | RunFailed;
export type Caller = { userId: string; role: string };

const MESSAGE: Record<ErrorCode, string> = {
  ai_disabled: "المساعد الذكي للإدارة متوقف حاليًا.",
  forbidden: "ليست لديك صلاحية لهذه الأداة.",
  rate_limited: "بلغت الحد المسموح لاستدعاء أدوات المساعد. حاول بعد وقت إعادة الضبط.",
  invalid_args: "مدخلات الأداة غير صالحة.",
  unknown_tool: "هذه الأداة غير موجودة.",
};
const FAILED_MESSAGE = "تعذر تنفيذ الأداة. لم تُعرض أي نتيجة. حاول لاحقًا.";
const STATUS: Record<ErrorCode, number> = { ai_disabled: 503, forbidden: 403, rate_limited: 429, invalid_args: 400, unknown_tool: 400 };

/** Daily cap per admin: env ADMIN_AI_DAILY_CALL_CAP, a whole number from 1 (at most 200), default 50. */
export function dailyCap(): number {
  const raw = (env as unknown as Record<string, unknown>).ADMIN_AI_DAILY_CALL_CAP;
  const n = typeof raw === "string" || typeof raw === "number" ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_DAILY_CAP) : DEFAULT_DAILY_CAP;
}

/** On only when the admin_ai setting is on AND the env kill switch (if set) is "1" or "true". Anything unreadable is off. */
export async function aiEnabled(db: D1Database | undefined): Promise<boolean> {
  if (!db) return false;
  const e = (env as unknown as Record<string, unknown>).ADMIN_AI_ENABLED;
  if (e !== undefined && !(typeof e === "string" && ["1", "true"].includes(e.trim().toLowerCase()))) return false;
  try { return (await getSetting(db, "admin.ai_enabled")) === true; } catch { return false; }
}

/** Tools this caller may use (what GET /admin/ai/tools returns). */
export function toolsFor(role: string): ContractTool[] {
  return TOOLS.filter((t) => can(role, rbacKey(t.required_permission))).map(publicTool);
}
export const toolList = (role: string) => ({ version: CONTRACT_VERSION, tools: toolsFor(role) });
export const mayUse = (role: string, toolName: string) => { const t = getTool(toolName); return !!t && can(role, rbacKey(t.required_permission)); };

async function audit(db: D1Database, who: Caller, tool: string, result: "success" | "denied" | "failed", runId: string, detail: Record<string, string | number | null>): Promise<boolean> {
  try {
    return await runAudited(db, async () => [await auditStatement(db, {
      actorId: who.userId, actorRole: who.role, action: AUDIT_ACTION, targetId: tool, result, source: "ai", detail: { ai_run_id: runId, ...detail },
    })]);
  } catch { return false; }
}

const day = (now: number) => new Date(now).toISOString().slice(0, 10);
const nextMidnight = (now: number) => new Date(Date.parse(day(now) + "T00:00:00Z") + 86400000).toISOString();

/**
 * One statement counts and inserts. It inserts nothing (changes 0) when the daily cap or the 10-minute limit is reached.
 * Returns the reservation id, or the time the admin may try again.
 */
async function reserve(db: D1Database, adminId: string, tool: string, now: number): Promise<{ ok: true; id: string } | { ok: false; reset: string }> {
  const id = crypto.randomUUID(), cap = dailyCap(), d = day(now);
  const r = await db.prepare(
    "INSERT INTO admin_ai_usage(id,admin_id,day,tool,created_at) SELECT ?,?,?,?,? " +
      "WHERE (SELECT COUNT(*) FROM admin_ai_usage WHERE admin_id=? AND day=?)<? AND (SELECT COUNT(*) FROM admin_ai_usage WHERE admin_id=? AND created_at>?)<?",
  ).bind(id, adminId, d, tool, now, adminId, d, cap, adminId, now - WINDOW_MS, REQUESTS_PER_10_MIN).run();
  if (r.meta.changes === 1) return { ok: true, id };
  const today = Number((await db.prepare("SELECT COUNT(*) AS n FROM admin_ai_usage WHERE admin_id=? AND day=?").bind(adminId, d).first<{ n: number }>())?.n ?? 0);
  if (today >= cap) return { ok: false, reset: nextMidnight(now) };
  const oldest = Number((await db.prepare("SELECT MIN(created_at) AS t FROM admin_ai_usage WHERE admin_id=? AND created_at>?").bind(adminId, now - WINDOW_MS).first<{ t: number | null }>())?.t ?? now);
  return { ok: false, reset: new Date(oldest + WINDOW_MS).toISOString() };
}
const release = (db: D1Database, id: string) => db.prepare("DELETE FROM admin_ai_usage WHERE id=?").bind(id).run().catch(() => undefined);

export async function run(toolName: unknown, input: unknown, who: Caller, now: number = Date.now()): Promise<RunResult> {
  const runId = crypto.randomUUID();
  const db = env.DB as D1Database | undefined;
  const known = getTool(toolName);
  // The audit target is a known tool name or the fixed "unknown_tool", never typed text. The typed name goes in the detail.
  const target = known?.name ?? "unknown_tool";
  const typed: Record<string, string> = known ? {} : { typed: (typeof toolName === "string" ? toolName : `[${typeof toolName}]`).slice(0, 64) };
  const refuse = async (code: ErrorCode, reset: string | null = null, why: Record<string, string> = {}): Promise<RunError> => {
    if (db) await audit(db, who, target, "denied", runId, { error: code, ...typed, ...why });
    return { ok: false, status: STATUS[code], body: { error: code, message: MESSAGE[code], request_id: runId, reset_at: reset } };
  };

  if (!(await aiEnabled(db)) || !db) return refuse("ai_disabled");
  const t: RegistryTool | undefined = known;
  if (!t) return refuse("unknown_tool");
  if (!can(who.role, rbacKey(t.required_permission))) return refuse("forbidden");
  const parsed = t.validator.safeParse(input ?? {});
  if (!parsed.success) return refuse("invalid_args");

  // A write tool checks its target before it takes a slot: a missing target is the admin's input problem, not a use of the cap.
  let pv: { summary: string; diff: Record<string, unknown> } | undefined;
  if (t.kind === "write") {
    const p = await t.preview!({ db, now }, parsed.data);
    if (!p.ok) {
      if (db) await audit(db, who, t.name, "denied", runId, { error: "invalid_args" });
      return { ok: false, status: 400, body: { error: "invalid_args", message: p.message, request_id: runId, reset_at: null } };
    }
    pv = { summary: p.summary, diff: p.diff };
  }

  const slot = await reserve(db, who.userId, t.name, now);
  if (!slot.ok) return refuse("rate_limited", slot.reset);

  const failed = (): RunFailed => ({
    ok: false, status: 500,
    body: { ai_run_id: runId, message: FAILED_MESSAGE, tool_call: { call_id: crypto.randomUUID(), tool: t.name, kind: t.kind, args: parsed.data, status: "failed", result: null, proposal_id: null } },
  });

  if (t.kind === "write" && pv) {
    let made;
    try { made = await createProposal(db, who, t, parsed.data, pv.diff, pv.summary, runId, now); } catch (e) { console.error("admin ai proposal failed", t.name, e); made = { ok: false as const }; }
    if (!made.ok) {
      await release(db, slot.id);
      await audit(db, who, t.name, "failed", runId, { error: "proposal_failed" });
      return failed();
    }
    return {
      ok: true, status: 201,
      body: { ai_run_id: runId, tool_call: { call_id: crypto.randomUUID(), tool: t.name, kind: "write", args: parsed.data, status: "proposed", result: null, proposal_id: made.proposal.id }, proposals: [made.proposal] },
    };
  }

  let out;
  try {
    out = await t.handler!({ db, now }, parsed.data);
  } catch (e) {
    console.error("admin ai tool failed", t.name, e); // full error stays in the server log
    await release(db, slot.id);
    await audit(db, who, t.name, "failed", runId, { error: "handler_failed" });
    return failed();
  }
  // A call without its audit row is not allowed: the result is dropped when the row cannot be written.
  if (!(await audit(db, who, t.name, "success", runId, { rows: out.rows }))) {
    console.error(AUDIT_UNAVAILABLE, "admin ai call dropped", t.name);
    await release(db, slot.id);
    await audit(db, who, t.name, "failed", runId, { error: "audit_unavailable" }); // best effort: may fail too
    return failed();
  }
  return {
    ok: true, status: 200,
    body: { ai_run_id: runId, tool_call: { call_id: crypto.randomUUID(), tool: t.name, kind: "read", args: parsed.data, status: "ran", result: out.result, source: out.source, proposal_id: null } },
  };
}
