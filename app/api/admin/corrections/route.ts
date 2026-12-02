import { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { clientIp, getCurrentUser, isReviewer, sameOrigin } from "@/app/auth";
import { apiError } from "@/lib/api-error";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";
import { auditAdminDenied } from "@/lib/audit-denied";
import { TRIAGE_STATUSES, type TriageStatus } from "@/lib/corrections";

/**
 * POST /api/admin/corrections (NOOR-ADM-09, order 019 O19-11i): a reviewer or admin with verified MFA marks a correction
 * report RESOLVED, DISMISSED or back to OPEN, with an optional note. Each decision is one CORRECTION_TRIAGE row in the
 * hash-chained audit log (target = the report id); the latest row is the report status. No migration, no delete.
 */
const ROUTE = "/api/admin/corrections";
const NO_STORE = { "Cache-Control": "no-store" };
const err = (error: string, status: number) => apiError(error, status, {}, NO_STORE);

export async function POST(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || !isReviewer(u)) { await auditAdminDenied(req, ROUTE); return err("REVIEWER_ACCESS_REQUIRED", 403); }
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  let b: { id?: unknown; status?: unknown; note?: unknown };
  try { b = await req.json(); } catch { return err("INVALID_JSON", 400); }
  if (!b || typeof b !== "object") return err("INVALID_JSON", 400);
  const id = typeof b.id === "string" ? b.id : "";
  const status = b.status as TriageStatus;
  const note = typeof b.note === "string" ? b.note.trim() : "";
  if (!TRIAGE_STATUSES.includes(status) || note.length > 500) return err("INVALID_TRIAGE", 400);
  const report = await db.prepare("SELECT id FROM audit_events WHERE id=? AND action='CORRECTION_REPORT'").bind(id).first<{ id: string }>();
  if (!report) return err("REPORT_NOT_FOUND", 404);
  const done = await runAudited(db, async () => [
    await auditStatement(db, { actorId: u.userId, actorRole: u.role, action: "CORRECTION_TRIAGE", targetId: id, detail: { status, note }, source: clientIp(req) }),
  ]);
  if (!done) return err(AUDIT_UNAVAILABLE, 503);
  return NextResponse.json({ id, status }, { headers: NO_STORE });
}
