import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, isStaff } from "@/app/auth";
import { auditAdminDenied } from "@/lib/audit-denied";
import { initEngines } from "@/lib/engines/init";
import { status } from "@/lib/engines/registry";
import { can } from "@/lib/rbac";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET: engine list with health. Staff holding audit.read (today: admin) with a verified MFA session.
 * getCurrentUser already treats an unverified staff session as signed out, same as /api/admin/audit.
 * Engines are registered lazily here: nothing emits events yet, so startup init is not needed.
 * Startup init comes with ENG-02, when the first emitter lands. shortcut: module state is per instance (per Worker isolate),
 * so health shows what this instance saw, not the whole fleet. Upgrade when health must be shared (store it in D1).
 */
export async function GET(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || !isStaff(u) || !u.mfaVerified || !can(u.role, "audit.read")) {
    await auditAdminDenied(req, "/api/admin/engines");
    return NextResponse.json({ error: "ADMIN_ACCESS_REQUIRED" }, { status: 403, headers: NO_STORE });
  }
  initEngines();
  return NextResponse.json({ engines: status(), generated_at: new Date().toISOString() }, { headers: NO_STORE });
}
