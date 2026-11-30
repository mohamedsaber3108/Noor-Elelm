import { NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { getCurrentUser, isAdmin } from "@/app/auth";
import { apiError } from "@/lib/api-error";
import { auditAdminDenied } from "@/lib/audit-denied";
import { computeLearnerKpis } from "@/lib/learner-kpis";

const NO_STORE = { "Cache-Control": "no-store" };
const err = (error: string, status: number) => apiError(error, status, {}, NO_STORE);

/**
 * GET: learner KPIs (NOOR-ADM-02). Admin with a verified MFA session only (same check as the audit and users routes,
 * which is the users.manage level in lib/rbac.ts: learner data is not for editorial staff). Read-only, no-store.
 * A failed query returns 500, never zeros.
 */
export async function GET(req?: Request) {
  const u = await getCurrentUser();
  if (!isAdmin(u)) {
    await auditAdminDenied(req, "/api/admin/kpis");
    return err("ADMIN_ACCESS_REQUIRED", 403);
  }
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  try {
    return NextResponse.json(await computeLearnerKpis(db), { headers: NO_STORE });
  } catch (e) {
    console.error("admin kpis query failed", e); // full error stays in the server log; the response has no detail
    return err("KPI_QUERY_FAILED", 500);
  }
}
