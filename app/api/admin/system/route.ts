import { NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { getCurrentUser, isAdmin } from "@/app/auth";
import { apiError } from "@/lib/api-error";
import { auditAdminDenied } from "@/lib/audit-denied";
import { systemStatus } from "@/lib/system-status";

const NO_STORE = { "Cache-Control": "no-store" };
const err = (error: string, status: number) => apiError(error, status, {}, NO_STORE);

/**
 * GET: system status (NOOR-ADM-05). Admin with a verified MFA session only, same check as /api/admin/kpis.
 * Read-only, no-store. A database that does not answer is 503 with no detail; the full error stays in the server log.
 */
export async function GET(req?: Request) {
  const u = await getCurrentUser();
  if (!isAdmin(u)) {
    await auditAdminDenied(req, "/api/admin/system");
    return err("ADMIN_ACCESS_REQUIRED", 403);
  }
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  try {
    return NextResponse.json(await systemStatus(db, env as unknown as Record<string, unknown>), { headers: NO_STORE });
  } catch (e) {
    console.error("admin system status failed", e);
    return err("SYSTEM_STATUS_FAILED", 503);
  }
}
