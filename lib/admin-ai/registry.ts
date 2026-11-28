/**
 * Admin AI tool registry (NOOR-ADM-AI-01, phase ADM-AI-01: read tools only).
 * Entries follow $defs/tool in docs/ADMIN_AI_CONTRACT.json. `handler` and `validator` are runtime parts and are not
 * part of the contract entry (publicTool() strips them). Tool results hold allow-listed columns only: ids, actions,
 * statuses and counts. No names, emails, free text, hashes or secrets.
 * Arabic only in descriptions and sources.
 */
import { z } from "zod";
import type { PermissionKey } from "@/lib/rbac";

export const CONTRACT_VERSION = "1.0.0";
/** Contract limits.maxRowsPerRead. */
export const MAX_ROWS = 50;

export type ToolKind = "read" | "write" | "money" | "destructive";

export type ToolContext = { db: D1Database; now: number };
export type ToolResult = { result: Record<string, unknown>; source: string; rows: number };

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
  handler: (ctx: ToolContext, input: Record<string, unknown>) => Promise<ToolResult>;
};

/** "audit:read" (contract spelling) -> "audit.read" (the key in lib/rbac.ts CATALOGUE). */
export const rbacKey = (permission: string) => permission.replace(":", ".") as PermissionKey;

const limitSchema = { type: "object", additionalProperties: false, properties: { limit: { type: "integer", minimum: 1, maximum: MAX_ROWS, default: 20 } } } as const;
const limitValidator = z.object({ limit: z.number().int().min(1).max(MAX_ROWS).default(20) }).strict();
const iso = (ms: number) => new Date(ms).toISOString();

const listAdminRequests: RegistryTool = {
  name: "list_admin_requests",
  description: "قائمة طلبات الترقية إلى مدير التي تنتظر موافقة مدير ثانٍ. أرقام التعريف والتواريخ فقط.",
  kind: "read",
  required_permission: "users:manage",
  needs_step_up: false,
  needs_confirm: false,
  max_rows: MAX_ROWS,
  phase: "ADM-AI-01",
  input_schema: limitSchema,
  output_schema: {
    type: "object",
    properties: { requests: { type: "array", items: { type: "object", properties: { id: { type: "string" }, target_id: { type: "string" }, requested_by: { type: "string" }, created_at: { type: "string" }, expires_at: { type: "string" } } } } },
  },
  validator: limitValidator,
  async handler({ db, now }, input) {
    const rows = (await db.prepare(
      "SELECT id,target_id,requested_by,created_at,expires_at FROM admin_requests WHERE status='PENDING' AND expires_at>? ORDER BY created_at LIMIT ?",
    ).bind(now, input.limit).all<{ id: string; target_id: string; requested_by: string; created_at: number; expires_at: number }>()).results;
    const requests = rows.map((r) => ({ id: r.id, target_id: r.target_id, requested_by: r.requested_by, created_at: iso(r.created_at), expires_at: iso(r.expires_at) }));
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

const recentAuditEvents: RegistryTool = {
  name: "recent_audit_events",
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

export const TOOLS: readonly RegistryTool[] = [listAdminRequests, editorialQueueSummary, recentAuditEvents];

export const getTool = (name: unknown): RegistryTool | undefined => (typeof name === "string" ? TOOLS.find((t) => t.name === name) : undefined);

/** The contract entry without the runtime parts. */
export function publicTool(t: RegistryTool): ContractTool {
  const { validator: _v, handler: _h, ...entry } = t;
  return entry;
}
