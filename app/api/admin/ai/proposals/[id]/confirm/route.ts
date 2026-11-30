import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { getCurrentUser, isAdmin, sameOrigin } from "@/app/auth";
import { aiEnabled, mayUse } from "@/lib/admin-ai/run";
import { confirmProposal } from "@/lib/admin-ai/proposals";
import { auditAdminDenied } from "@/lib/audit-denied";

const NO_STORE = { "Cache-Control": "no-store" };
const ROUTE = "/api/admin/ai/proposals/[id]/confirm";
const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });
const err = (error: string, status: number, message?: string) => json({ error, ...(message ? { message } : {}), request_id: crypto.randomUUID() }, status);

/** Contract $defs/confirmRequest: the args_hash the admin saw, "sha256:" and 64 hex characters. */
const body = z.object({ args_hash: z.string().regex(/^sha256:[a-f0-9]{64}$/) }).strict();

/**
 * POST {args_hash}: runs the proposal once. Admin with a verified MFA session, same origin, kill switch on, the proposal is the caller's own,
 * pending and unexpired, the hash matches, the tool's permission is still held. Errors use the contract's codes (proposal_expired 410 or 409,
 * proposal_altered 409, forbidden 403, ai_disabled 503). No model is called.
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
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!id || id.length > 64 || !parsed.success) return err("invalid_args", 400, "مدخلات التأكيد غير صالحة.");
  // The kill switch is checked before anything is read or changed.
  if (!(await aiEnabled(db))) return err("ai_disabled", 503, "المساعد الذكي للإدارة متوقف حاليًا.");
  const r = await confirmProposal({ db, now: Date.now() }, { userId: u.userId, role: u.role }, id, parsed.data.args_hash, (tool) => mayUse(u.role, tool));
  if (!r.ok) return err(r.error, r.status, r.message);
  return json({ ok: true, proposal: r.proposal }, 200);
}
