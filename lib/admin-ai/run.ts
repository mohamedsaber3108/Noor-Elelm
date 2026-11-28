/**
 * Runs one admin AI tool (NOOR-ADM-AI-01). No model is called here: the tool runs directly (the chat model comes in ADM-AI-02).
 * Order of the gates, each refusal is audited: kill switch, unknown tool, permission, input, daily cap.
 * Every call writes one AI_TOOL_CALL audit row (source "ai"), allowed or refused. The row is also the daily counter,
 * so the cap survives restarts and needs no new table.
 * Only calls that ran (audit result "success") use the cap. Refused and failed calls do not.
 * shortcut: the cap check and the audit write are not one step, so calls at the same moment can all pass the check.
 * The excess is bounded: the audit writers race for one chain position and each retries at most MAX_TRIES times
 * (lib/audit.ts), so more than MAX_TRIES parallel calls start to fail with a failed status instead of running on.
 * Upgrade to a counter row updated in the same batch if the cap ever protects money.
 * shortcut: refused calls each write an audit row with no rate limit; only an authenticated admin can cause them.
 * TODO(ADM-AI-02): the contract rate limits (limits.requestsPer10Min = 30, limits.requestsPerDay = 200) come with the chat endpoint.
 */
import { env } from "cloudflare:workers";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";
import { can } from "@/lib/rbac";
import { getSetting } from "@/lib/settings";
import { CONTRACT_VERSION, getTool, publicTool, rbacKey, TOOLS, type ContractTool } from "./registry";

export const AUDIT_ACTION = "AI_TOOL_CALL";
export const DEFAULT_DAILY_CAP = 50;

export type ErrorCode = "ai_disabled" | "forbidden" | "rate_limited" | "invalid_args" | "unknown_tool";
export type RunError = { ok: false; status: number; body: { error: ErrorCode; message: string; request_id: string; reset_at: string | null } };
export type ToolCall = {
  call_id: string; tool: string; kind: "read"; args: Record<string, unknown>; status: "ran"; result: Record<string, unknown>; source: string; proposal_id: null;
};
export type RunOk = { ok: true; status: 200; body: { ai_run_id: string; tool_call: ToolCall } };
/** The tool broke or its audit row could not be written. Contract toolCall status "failed", HTTP 500. No result is returned. */
export type RunFailed = {
  ok: false; status: 500;
  body: { ai_run_id: string; message: string; tool_call: { call_id: string; tool: string; kind: "read"; args: Record<string, unknown>; status: "failed"; result: null; proposal_id: null } };
};
export type RunResult = RunOk | RunError | RunFailed;
export type Caller = { userId: string; role: string };

const MESSAGE: Record<ErrorCode, string> = {
  ai_disabled: "المساعد الذكي للإدارة متوقف حاليًا.",
  forbidden: "ليست لديك صلاحية لهذه الأداة.",
  rate_limited: "بلغت الحد اليومي لاستدعاء أدوات المساعد. حاول بعد وقت إعادة الضبط.",
  invalid_args: "مدخلات الأداة غير صالحة.",
  unknown_tool: "هذه الأداة غير موجودة.",
};
const FAILED_MESSAGE = "تعذر تنفيذ الأداة. لم تُعرض أي نتيجة. حاول لاحقًا.";
const STATUS: Record<ErrorCode, number> = { ai_disabled: 503, forbidden: 403, rate_limited: 429, invalid_args: 400, unknown_tool: 400 };

/** Daily cap per admin: env ADMIN_AI_DAILY_CALL_CAP, a whole number from 1, default 50. */
export function dailyCap(): number {
  const raw = (env as unknown as Record<string, unknown>).ADMIN_AI_DAILY_CALL_CAP;
  const n = typeof raw === "string" || typeof raw === "number" ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_DAILY_CAP;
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

async function audit(db: D1Database, who: Caller, tool: string, result: "success" | "denied" | "failed", runId: string, detail: Record<string, string | number | null>): Promise<boolean> {
  try {
    return await runAudited(db, async () => [await auditStatement(db, {
      actorId: who.userId, actorRole: who.role, action: AUDIT_ACTION, targetId: tool, result, source: "ai", detail: { ai_run_id: runId, ...detail },
    })]);
  } catch { return false; }
}

const day = (now: number) => new Date(now).toISOString().slice(0, 10);
const resetAt = (now: number) => new Date(Date.parse(day(now) + "T00:00:00Z") + 86400000).toISOString();

export async function run(toolName: unknown, input: unknown, who: Caller, now: number = Date.now()): Promise<RunResult> {
  const runId = crypto.randomUUID();
  const db = env.DB as D1Database | undefined;
  const known = getTool(toolName);
  // The audit target is a known tool name or the fixed "unknown_tool", never typed text. The typed name goes in the detail.
  const target = known?.name ?? "unknown_tool";
  const typed: Record<string, string> = known ? {} : { typed: (typeof toolName === "string" ? toolName : `[${typeof toolName}]`).slice(0, 64) };
  const refuse = async (code: ErrorCode, reset: string | null = null): Promise<RunError> => {
    if (db) await audit(db, who, target, "denied", runId, { error: code, ...typed });
    return { ok: false, status: STATUS[code], body: { error: code, message: MESSAGE[code], request_id: runId, reset_at: reset } };
  };

  if (!(await aiEnabled(db)) || !db) return refuse("ai_disabled");
  const t = known;
  if (!t) return refuse("unknown_tool");
  if (!can(who.role, rbacKey(t.required_permission))) return refuse("forbidden");
  const parsed = t.validator.safeParse(input ?? {});
  if (!parsed.success) return refuse("invalid_args");

  const used = (await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE actor_id=? AND action=? AND result='success' AND created_at>=?")
    .bind(who.userId, AUDIT_ACTION, day(now) + " 00:00:00").first<{ n: number }>())?.n ?? 0;
  if (Number(used) >= dailyCap()) return refuse("rate_limited", resetAt(now));

  const failed = (): RunFailed => ({
    ok: false, status: 500,
    body: { ai_run_id: runId, message: FAILED_MESSAGE, tool_call: { call_id: crypto.randomUUID(), tool: t.name, kind: "read", args: parsed.data, status: "failed", result: null, proposal_id: null } },
  });
  let out;
  try {
    out = await t.handler({ db, now }, parsed.data);
  } catch (e) {
    console.error("admin ai tool failed", t.name, e); // full error stays in the server log
    await audit(db, who, t.name, "failed", runId, { error: "handler_failed" });
    return failed();
  }
  // A call without its audit row is not allowed: the result is dropped when the row cannot be written.
  if (!(await audit(db, who, t.name, "success", runId, { rows: out.rows }))) {
    console.error(AUDIT_UNAVAILABLE, "admin ai call dropped", t.name);
    await audit(db, who, t.name, "failed", runId, { error: "audit_unavailable" }); // best effort: may fail too
    return failed();
  }
  return {
    ok: true, status: 200,
    body: { ai_run_id: runId, tool_call: { call_id: crypto.randomUUID(), tool: t.name, kind: "read", args: parsed.data, status: "ran", result: out.result, source: out.source, proposal_id: null } },
  };
}
