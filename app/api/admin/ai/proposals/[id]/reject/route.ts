import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { getCurrentUser, isAdmin, sameOrigin } from "@/app/auth";
import { rejectProposal } from "@/lib/admin-ai/proposals";
import { auditAdminDenied } from "@/lib/audit-denied";

const NO_STORE = { "Cache-Control": "no-store" };
const ROUTE = "/api/admin/ai/proposals/[id]/reject";
const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });
const err = (error: string, status: number, message?: string) => json({ error, ...(message ? { message } : {}), request_id: crypto.randomUUID() }, status);

/**
 * POST: cancels the caller's own pending proposal (the panel's "Cancel"; the contract calls it reject). Nothing is executed.
 * Admin with a verified MFA session and the same origin. It works while the kill switch is off, so a pending proposal can always be withdrawn.
 */
export async function POST(req: NextRequest, ctx?: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u || !isAdmin(u)) {
    await auditAdminDenied(req, ROUTE);
    return err("ADMIN_ACCESS_REQUIRED", 403);
  }
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const id = (await ctx?.params)?.id;
  if (!id || id.length > 64) return err("invalid_args", 400, "مدخلات الإلغاء غير صالحة.");
  const r = await rejectProposal(db, { userId: u.userId, role: u.role }, id, Date.now());
  if (!r.ok) return err(r.error, r.status, r.message);
  return json({ ok: true, proposal: r.proposal }, 200);
}
