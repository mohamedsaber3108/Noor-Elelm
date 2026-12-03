import { NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { getCurrentUser, isAdmin } from "@/app/auth";
import { apiError } from "@/lib/api-error";
import { auditAdminDenied } from "@/lib/audit-denied";
import { eventCounts } from "@/lib/events";
import { can } from "@/lib/rbac";

const NO_STORE = { "Cache-Control": "no-store" };
const err = (error: string, status: number) => apiError(error, status, {}, NO_STORE);

/**
 * GET: server-side event counts (S03). Holders of audit.read only (the admin role), verified MFA session. Counts per event name,
 * day and release; groups under 5 are hidden. Never rows, never a user id. Read-only, no-store.
 */
export async function GET(req?: Request) {
  const u = await getCurrentUser();
  if (!u || !isAdmin(u) || !can(u.role, "audit.read")) {
    await auditAdminDenied(req, "/api/admin/events");
    return err("ADMIN_ACCESS_REQUIRED", 403);
  }
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const d = Number(new URL(req?.url ?? "http://x/").searchParams.get("days") ?? 30);
  const days = [7, 30, 90].includes(d) ? d : 30;
  try {
    return NextResponse.json(await eventCounts(db, days), { headers: NO_STORE });
  } catch (e) {
    console.error("admin events query failed", e);
    return err("EVENTS_QUERY_FAILED", 500);
  }
}
