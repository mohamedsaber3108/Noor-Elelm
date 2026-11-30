import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { clientIp, getCurrentUser, isReviewer, sameOrigin } from "@/app/auth";
import { apiError } from "@/lib/api-error";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";
import { auditAdminDenied } from "@/lib/audit-denied";
import { csvFile, csvRow } from "@/lib/csv";
import { computeEditorialReport, editorialReportRows, REPORT_COLUMNS } from "@/lib/editorial-report";

/**
 * POST /api/admin/editorial/export (NOOR-ADM-07, matrix A16): the editorial dashboard counts as a CSV file.
 * Same people as the dashboard (reviewer or admin, verified MFA), same origin. Counts only: no names, emails or content text,
 * so no step-up (the user export, which holds personal data, keeps its step-up). The EDITORIAL_EXPORT audit row is written
 * FIRST: no audit row, no file. No schedule, no PDF (the row says CSV only).
 */
const ROUTE = "/api/admin/editorial/export";
const NO_STORE = { "Cache-Control": "no-store" };
const err = (error: string, status: number) => apiError(error, status, {}, NO_STORE);

export async function POST(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || !isReviewer(u)) { await auditAdminDenied(req, ROUTE); return err("REVIEWER_ACCESS_REQUIRED", 403); }
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const now = new Date();
  const rows = editorialReportRows(await computeEditorialReport(db), now);
  const done = await runAudited(db, async () => [
    await auditStatement(db, { actorId: u.userId, actorRole: u.role, action: "EDITORIAL_EXPORT", targetId: "editorial", detail: { rows: rows.length }, source: clientIp(req) }),
  ]);
  if (!done) return err(AUDIT_UNAVAILABLE, 503);
  const day = now.toISOString().slice(0, 10);
  return new NextResponse(csvFile([csvRow(REPORT_COLUMNS), ...rows.map((r) => csvRow(r))]), {
    headers: {
      ...NO_STORE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"noor-editorial-" + day + ".csv\"",
      "X-Content-Type-Options": "nosniff",
      "X-Export-Rows": String(rows.length),
    },
  });
}
