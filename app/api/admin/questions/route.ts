import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { clientIp, getCurrentUser, sameOrigin } from "@/app/auth";
import { apiError } from "@/lib/api-error";
import { auditAdminDenied } from "@/lib/audit-denied";
import { LEVELS, STATUSES, approveQuestion, createQuestion, editQuestion, fieldsSchema, listQuestions, retireQuestion } from "@/lib/question-admin";
import { can } from "@/lib/rbac";

const NO_STORE = { "Cache-Control": "no-store" };
const ROUTE = "/api/admin/questions";
const err = (error: string, status: number, extra: object = {}) => apiError(error, status, extra as Record<string, unknown>, NO_STORE);

/**
 * Question bank admin (NOOR-ADM-03). Staff with quiz.manage and a verified MFA session (getCurrentUser treats an unverified
 * staff session as signed out): admin and the editorial roles. Approve needs quiz.approve (admin only). Writes need the same origin.
 * Every write is audited (QUESTION_CREATED, QUESTION_EDITED, QUESTION_RETIRED, QUESTION_APPROVED); a refusal writes ADMIN_DENIED.
 * No delete: retire keeps the row. Learners get only APPROVED questions (lib/question-admin.ts approvedQuestions).
 */
async function manager(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || !can(u.role, "quiz.manage")) { await auditAdminDenied(req, ROUTE); return null; }
  return u;
}

const listQuery = z.object({
  status: z.enum(STATUSES).optional(),
  level: z.enum(LEVELS).optional(),
  page: z.string().regex(/^\d{1,5}$/).transform(Number).pipe(z.number().int().min(1)).optional(),
});

/** GET ?status=&level=&page= -> one page of questions (newest first), the total and the count per status. */
export async function GET(req: NextRequest) {
  const u = await manager(req);
  if (!u) return err("ADMIN_ACCESS_REQUIRED", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const q = listQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.success) return err("INVALID_INPUT", 400);
  const data = await listQuestions(db, { status: q.data.status, level: q.data.level, page: q.data.page ?? 1 });
  return NextResponse.json({ ...data, can: { approve: can(u.role, "quiz.approve") } }, { headers: NO_STORE });
}

/** POST {level, type, question, options:[{key,label}], correctKey, hint, explanation, sourceUrl} creates a DRAFT. */
export async function POST(req: NextRequest) {
  const u = await manager(req);
  if (!u) return err("ADMIN_ACCESS_REQUIRED", 403);
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const f = fieldsSchema.safeParse(await req.json().catch(() => null));
  if (!f.success) return err("INVALID_QUESTION", 400, { fields: [...new Set(f.error.issues.map((i) => String(i.path[0] ?? "")))] });
  const r = await createQuestion(db, u, clientIp(req), f.data);
  if (!r.ok) return err(r.error, r.status);
  return NextResponse.json({ ok: true, id: r.id, status: "DRAFT" }, { status: 201, headers: NO_STORE });
}

/** Approve must send the digest the list returned for that row (lib/question-admin.ts rowDigest). */
const digestBody = z.object({ digest: z.string().regex(/^[0-9a-f]{64}$/) });
const head = z.object({ id: z.string().min(1).max(80), action: z.enum(["edit", "retire", "approve"]) });

/** PUT {id, action:"edit"|"retire"|"approve", ...fields for edit, digest for approve}. A changed row answers 409 QUESTION_CHANGED with an Arabic message. */
export async function PUT(req: NextRequest) {
  const u = await manager(req);
  if (!u) return err("ADMIN_ACCESS_REQUIRED", 403);
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const raw = await req.json().catch(() => null);
  const h = head.safeParse(raw);
  if (!h.success) return err("INVALID_INPUT", 400);
  const { id, action } = h.data;
  const source = clientIp(req);
  if (action === "approve") {
    if (!can(u.role, "quiz.approve")) { await auditAdminDenied(req, ROUTE); return err("APPROVE_PERMISSION_REQUIRED", 403); }
    const d = digestBody.safeParse(raw);
    if (!d.success) return err("INVALID_INPUT", 400);
    const r = await approveQuestion(db, u, source, id, d.data.digest);
    return r.ok ? NextResponse.json({ ok: true, status: "APPROVED" }, { headers: NO_STORE }) : err(r.error, r.status, r.message ? { message: r.message } : {});
  }
  if (action === "retire") {
    const r = await retireQuestion(db, u, source, id);
    return r.ok ? NextResponse.json({ ok: true, status: "RETIRED" }, { headers: NO_STORE }) : err(r.error, r.status);
  }
  const f = fieldsSchema.safeParse(raw);
  if (!f.success) return err("INVALID_QUESTION", 400, { fields: [...new Set(f.error.issues.map((i) => String(i.path[0] ?? "")))] });
  const r = await editQuestion(db, u, source, id, f.data);
  if (!r.ok) return err(r.error, r.status);
  return NextResponse.json({ ok: true, status: r.status }, { headers: NO_STORE });
}
