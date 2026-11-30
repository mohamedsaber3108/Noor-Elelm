import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { getCurrentUser, isAdmin } from "@/app/auth";
import { aiEnabled } from "@/lib/admin-ai/run";
import { listProposals, PROPOSAL_TTL_MS } from "@/lib/admin-ai/proposals";
import { auditAdminDenied } from "@/lib/audit-denied";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });

/**
 * GET: the signed-in admin's own proposals (newest first, at most 20, contract $defs/proposal) and whether the assistant is on.
 * Other admins' proposals are never listed. Admin with a verified MFA session only, same guard as the audit route.
 */
export async function GET(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || !isAdmin(u)) {
    await auditAdminDenied(req, "/api/admin/ai/proposals");
    return json({ error: "ADMIN_ACCESS_REQUIRED", request_id: crypto.randomUUID() }, 403);
  }
  const db = env.DB;
  if (!db) return json({ error: "DATABASE_UNAVAILABLE", request_id: crypto.randomUUID() }, 503);
  return json({ enabled: await aiEnabled(db), ttl_minutes: PROPOSAL_TTL_MS / 60000, proposals: await listProposals(db, u.userId, Date.now()) }, 200);
}
