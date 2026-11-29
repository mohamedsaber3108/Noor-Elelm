/**
 * Admin AI tool registry (NOOR-ADM-AI-01 read tools, NOOR-ADM-AI-02 two write tools).
 * Entries follow $defs/tool in docs/ADMIN_AI_CONTRACT.json. `handler`, `preview`, `effects` and `validator` are runtime parts and
 * are not part of the contract entry (publicTool() strips them). Tool results hold allow-listed columns only: ids, actions,
 * statuses and counts. No emails, hashes or secrets.
 *
 * Names: the contract's readToolsPhase1 list names list_audit_events, so the audit tool uses that name (it was recent_audit_events in
 * ADM-AI-01; no alias is kept). list_admin_requests and editorial_queue_summary are not in the contract's starter list; the contract says a
 * site adds the tools it has data for, so they keep their own names.
 *
 * Write tools (kind "write", needs_confirm true): run() never executes them. It stores a proposal (lib/admin-ai/proposals.ts); only the
 * same admin's confirm, once, before it expires, runs `effects`. The contract says write needs no step-up. There is no publish tool:
 * the draft note is stored as DRAFT and nothing here can release it.
 * Arabic only in descriptions, summaries and sources.
 */
import { z } from "zod";
import type { PermissionKey } from "@/lib/rbac";

export const CONTRACT_VERSION = "1.0.0";
/** Contract limits.maxRowsPerRead. */
export const MAX_ROWS = 50;

export type ToolKind = "read" | "write" | "money" | "destructive";

export type ToolContext = { db: D1Database; now: number };
export type ToolResult = { result: Record<string, unknown>; source: string; rows: number };
/** What a write tool would change, checked now. summary is Arabic text for the admin; diff is exactly what will be stored. */
export type Preview = { ok: true; summary: string; diff: Record<string, unknown> } | { ok: false; message: string };

/** The part of an entry that the contract describes (the shape GET /admin/ai/tools returns). */
export type ContractTool = {
  name: string;
  description: string;
  kind: ToolKind;
  required_permission: string; // "resource:action", checked server-side
  needs_step_up: boolean;
  needs_confirm: boolean;
  max_rows: number;
  phase: "ADM-AI-01" | "ADM-AI-02";
  input_schema: Record<string, unknown>;
  output_schema: Record<string, unknown>;
};

export type RegistryTool = ContractTool & {
  validator: z.ZodType<Record<string, unknown>>;
  /** Read tools only. */
  handler?: (ctx: ToolContext, input: Record<string, unknown>) => Promise<ToolResult>;
  /** Write tools only: checks the target now and describes the change. */
  preview?: (ctx: ToolContext, args: Record<string, unknown>) => Promise<Preview>;
  /**
   * Write tools only: the statements the confirm batch runs. The first one is a guard that fails the whole batch (integer overflow) when the
   * target is no longer what the preview described, so a change between propose and confirm can never be applied unseen.
   */
  effects?: (ctx: ToolContext, args: Record<string, unknown>, p: { proposalId: string; adminId: string }) => D1PreparedStatement[];
};

/** "audit:read" (contract spelling) -> "audit.read" (the key in lib/rbac.ts CATALOGUE). */
export const rbacKey = (permission: string) => permission.replace(":", ".") as PermissionKey;

const limitSchema = { type: "object", additionalProperties: false, properties: { limit: { type: "integer", minimum: 1, maximum: MAX_ROWS, default: 20 } } } as const;
const limitValidator = z.object({ limit: z.number().int().min(1).max(MAX_ROWS).default(20) }).strict();
const iso = (ms: number) => new Date(ms).toISOString();
/** The statement that stops a batch when its condition is false (integer overflow, the pattern of lib/admin-requests.ts). */
const guard = (db: D1Database, existsSql: string, ...args: unknown[]) =>
  db.prepare(`SELECT CASE WHEN EXISTS(${existsSql}) THEN 1 ELSE abs(-9223372036854775808) END AS ok`).bind(...args);

const listAdminRequests: RegistryTool = {
  name: "list_admin_requests",
  description: "قائمة طلبات الترقية إلى مدير التي تنتظر موافقة مدير ثانٍ، مع المدير المُسنَد إليه الطلب إن وُجد. أرقام التعريف والتواريخ فقط.",
  kind: "read",
  required_permission: "users:manage",
  needs_step_up: false,
  needs_confirm: false,
  max_rows: MAX_ROWS,
  phase: "ADM-AI-01",
  input_schema: limitSchema,
  output_schema: {
    type: "object",
    properties: { requests: { type: "array", items: { type: "object", properties: { id: { type: "string" }, target_id: { type: "string" }, requested_by: { type: "string" }, assigned_to: { type: ["string", "null"] }, created_at: { type: "string" }, expires_at: { type: "string" } } } } },
  },
  validator: limitValidator,
  async handler({ db, now }, input) {
    const rows = (await db.prepare(
      "SELECT id,target_id,requested_by,assigned_to,created_at,expires_at FROM admin_requests WHERE status='PENDING' AND expires_at>? ORDER BY created_at LIMIT ?",
    ).bind(now, input.limit).all<{ id: string; target_id: string; requested_by: string; assigned_to: string | null; created_at: number; expires_at: number }>()).results;
    const requests = rows.map((r) => ({ id: r.id, target_id: r.target_id, requested_by: r.requested_by, assigned_to: r.assigned_to, created_at: iso(r.created_at), expires_at: iso(r.expires_at) }));
    return { result: { requests }, source: "سجل طلبات الترقية", rows: requests.length };
  },
};

const editorialQueueSummary: RegistryTool = {
  name: "editorial_queue_summary",
  description: "عدد مواد التحرير في كل حالة. أعداد فقط، بلا نصوص أو عناوين.",
  kind: "read",
  required_permission: "editorial:read_dashboard",
  needs_step_up: false,
  needs_confirm: false,
  max_rows: MAX_ROWS,
  phase: "ADM-AI-01",
  input_schema: { type: "object", additionalProperties: false, properties: {} },
  output_schema: {
    type: "object",
    properties: { total: { type: "integer" }, by_status: { type: "array", items: { type: "object", properties: { status: { type: "string" }, count: { type: "integer" } } } } },
  },
  validator: z.object({}).strict(),
  async handler({ db }) {
    const rows = (await db.prepare("SELECT status, COUNT(*) AS n FROM content_items GROUP BY status ORDER BY status")
      // No LIMIT: content statuses are a small fixed set, and a LIMIT would make the total (the sum of the counts) wrong.
      .all<{ status: string; n: number }>()).results;
    const by_status = rows.map((r) => ({ status: r.status, count: Number(r.n) }));
    return { result: { total: by_status.reduce((a, r) => a + r.count, 0), by_status }, source: "سجل مواد التحرير", rows: by_status.length };
  },
};

const listAuditEvents: RegistryTool = {
  name: "list_audit_events",
  description: "آخر أحداث سجل التدقيق: رقم الحدث ووقته ومعرّف المنفّذ واسم الإجراء والنتيجة فقط.",
  kind: "read",
  required_permission: "audit:read",
  needs_step_up: false,
  needs_confirm: false,
  max_rows: MAX_ROWS,
  phase: "ADM-AI-01",
  input_schema: limitSchema,
  output_schema: {
    type: "object",
    properties: { events: { type: "array", items: { type: "object", properties: { seq: { type: ["integer", "null"] }, at: { type: ["string", "null"] }, actor_id: { type: "string" }, action: { type: "string" }, result: { type: ["string", "null"] } } } } },
  },
  validator: limitValidator,
  async handler({ db }, input) {
    const rows = (await db.prepare("SELECT seq,created_at,actor_id,action,result FROM audit_events ORDER BY rowid DESC LIMIT ?")
      .bind(input.limit).all<{ seq: number | null; created_at: string | null; actor_id: string; action: string; result: string | null }>()).results;
    const events = rows.map((r) => ({ seq: r.seq, at: r.created_at ? r.created_at.replace(" ", "T") + "Z" : null, actor_id: r.actor_id, action: r.action, result: r.result }));
    return { result: { events }, source: "سجل التدقيق", rows: events.length };
  },
};

const noteText = z.string().trim().min(5).max(2000)
  .refine((s) => !/[<>]/.test(s), "NO_TAGS")
  .refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s), "NO_CONTROL");

const draftEditorialNote: RegistryTool = {
  name: "draft_editorial_note",
  description: "يحفظ مسودة ملاحظة تحريرية على مادة أو على قرار مراجعة. تُحفظ كمسودة موسومة «بمساعدة الذكاء الاصطناعي» ولا تُنشر أبدًا. تنتظر تأكيدك.",
  kind: "write",
  required_permission: "content:edit",
  needs_step_up: false,
  needs_confirm: true,
  max_rows: 1,
  phase: "ADM-AI-02",
  input_schema: {
    type: "object", additionalProperties: false, required: ["target_kind", "target_id", "body"],
    properties: { target_kind: { type: "string", enum: ["content", "review"] }, target_id: { type: "string", minLength: 1, maxLength: 80 }, body: { type: "string", minLength: 5, maxLength: 2000 } },
  },
  output_schema: { type: "object", properties: { note_id: { type: "string" }, status: { type: "string", enum: ["DRAFT"] } } },
  validator: z.object({ target_kind: z.enum(["content", "review"]), target_id: z.string().min(1).max(80), body: noteText }).strict(),
  async preview({ db }, args) {
    const kind = args.target_kind as "content" | "review", id = args.target_id as string;
    const row = kind === "content"
      ? await db.prepare("SELECT title AS label FROM content_items WHERE id=?").bind(id).first<{ label: string }>()
      : await db.prepare("SELECT content_id AS label FROM reviews WHERE id=?").bind(id).first<{ label: string }>();
    if (!row) return { ok: false, message: kind === "content" ? "لم نجد هذه المادة." : "لم نجد قرار المراجعة هذا." };
    return {
      ok: true,
      summary: `حفظ مسودة ملاحظة تحريرية (بمساعدة الذكاء الاصطناعي، دون نشر) على ${kind === "content" ? "المادة" : "قرار المراجعة على المادة"}: ${row.label}`,
      diff: { target_kind: kind, target_id: id, status: "DRAFT", ai_assisted: true, note_body: args.body },
    };
  },
  effects({ db }, args, { proposalId, adminId }) {
    const table = args.target_kind === "content" ? "content_items" : "reviews"; // fixed names, never taken from the request text
    return [
      guard(db, `SELECT 1 FROM ${table} WHERE id=?`, args.target_id),
      db.prepare("INSERT INTO editorial_notes(id,target_kind,target_id,body,status,ai_assisted,created_by,proposal_id) VALUES(?,?,?,?,'DRAFT',1,?,?)")
        .bind(crypto.randomUUID(), args.target_kind, args.target_id, args.body, adminId, proposalId),
    ];
  },
};

const assignAdminRequest: RegistryTool = {
  name: "assign_admin_request",
  description: "يُسند طلب ترقية معلّقًا إلى مدير محدد ليراجعه. لا يوافق على الطلب ولا يرفضه. ينتظر تأكيدك.",
  kind: "write",
  required_permission: "users:manage",
  needs_step_up: false,
  needs_confirm: true,
  max_rows: 1,
  phase: "ADM-AI-02",
  input_schema: {
    type: "object", additionalProperties: false, required: ["request_id", "assignee_id"],
    properties: { request_id: { type: "string", minLength: 1, maxLength: 64 }, assignee_id: { type: "string", minLength: 1, maxLength: 64 } },
  },
  output_schema: { type: "object", properties: { request_id: { type: "string" }, assigned_to: { type: "string" } } },
  validator: z.object({ request_id: z.string().min(1).max(64), assignee_id: z.string().min(1).max(64) }).strict(),
  async preview({ db, now }, args) {
    const req = await db.prepare("SELECT id,target_id,requested_by,status,expires_at FROM admin_requests WHERE id=?").bind(args.request_id)
      .first<{ id: string; target_id: string; requested_by: string; status: string; expires_at: number }>();
    if (!req || req.status !== "PENDING" || req.expires_at <= now) return { ok: false, message: "هذا الطلب غير موجود أو لم يعد معلّقًا." };
    const a = await db.prepare("SELECT id,display_name,role,suspended_at FROM users WHERE id=?").bind(args.assignee_id)
      .first<{ id: string; display_name: string; role: string; suspended_at: number | null }>();
    if (!a || a.role !== "admin" || a.suspended_at != null) return { ok: false, message: "المُسنَد إليه يجب أن يكون مديرًا نشطًا." };
    if (a.id === req.requested_by || a.id === req.target_id) return { ok: false, message: "لا يُسنَد الطلب إلى من طلبه أو إلى المرشح نفسه." };
    return {
      ok: true,
      summary: `إسناد طلب الترقية إلى المدير: ${a.display_name}`,
      diff: { request_id: req.id, assignee_id: a.id, assignee_name: a.display_name },
    };
  },
  effects({ db, now }, args) {
    return [
      // Same rules as the preview, checked again inside the batch: the request is still pending and unexpired, the assignee is still an active admin,
      // and is neither the requester nor the candidate.
      guard(
        db,
        "SELECT 1 FROM admin_requests r JOIN users u ON u.id=? WHERE r.id=? AND r.status='PENDING' AND r.expires_at>? AND u.role='admin' AND u.suspended_at IS NULL AND u.id<>r.requested_by AND u.id<>r.target_id",
        args.assignee_id, args.request_id, now,
      ),
      db.prepare("UPDATE admin_requests SET assigned_to=? WHERE id=? AND status='PENDING'").bind(args.assignee_id, args.request_id),
    ];
  },
};

export const TOOLS: readonly RegistryTool[] = [listAdminRequests, editorialQueueSummary, listAuditEvents, draftEditorialNote, assignAdminRequest];

export const getTool = (name: unknown): RegistryTool | undefined => (typeof name === "string" ? TOOLS.find((t) => t.name === name) : undefined);

/** The contract entry without the runtime parts. */
export function publicTool(t: RegistryTool): ContractTool {
  const { validator: _v, handler: _h, preview: _p, effects: _e, ...entry } = t;
  return entry;
}
