import { NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { getCurrentUser, isReviewer } from "@/app/auth";
import { auditAdminDenied } from "@/lib/audit-denied";
import { computeEditorialReport } from "@/lib/editorial-report";

const NO_STORE = { "Cache-Control": "no-store" };
const err = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * GET: editorial dashboard on real counts. Reviewer or admin with a verified MFA session. Read-only, no-store.
 * The counts come from lib/editorial-report.ts, the same source as the CSV export.
 */
export async function GET(req?: Request) {
  const u = await getCurrentUser();
  if (!isReviewer(u)) {
    await auditAdminDenied(req, "/api/admin/editorial");
    return err("REVIEWER_ACCESS_REQUIRED", 403);
  }
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  return NextResponse.json(await computeEditorialReport(db), { headers: NO_STORE });
}
