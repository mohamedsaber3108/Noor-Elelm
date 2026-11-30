import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdmin, sameOrigin } from "@/app/auth";
import { auditAdminDenied } from "@/lib/audit-denied";
import { run, toolList } from "@/lib/admin-ai/run";

const NO_STORE = { "Cache-Control": "no-store" };
const ROUTE = "/api/admin/ai/tools";
const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });
/** Same fields as the run() errors: the error code and a request_id (contract $defs/errorResponse). */
const err = (error: string, status: number) => json({ error, request_id: crypto.randomUUID() }, status);

/** GET: the tools this caller may use (contract $defs/toolList). Admin with a verified MFA session only, same guard as the audit route. */
export async function GET(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || !isAdmin(u)) {
    await auditAdminDenied(req, ROUTE);
    return err("ADMIN_ACCESS_REQUIRED", 403);
  }
  return json(toolList(u.role), 200);
}

const body = z.object({ tool: z.string().min(1).max(64), input: z.unknown().optional() }).strict();

/**
 * POST {tool, input}: runs one read tool now (200), or for a write tool stores a pending proposal and changes nothing (201; confirm it
 * at /api/admin/ai/proposals/[id]/confirm). No model is called. The gates (kill switch, permission, input, caps) and the audit row are in
 * lib/admin-ai/run.ts. Answers the contract's tool call or its error shape.
 */
export async function POST(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || !isAdmin(u)) {
    await auditAdminDenied(req, ROUTE);
    return err("ADMIN_ACCESS_REQUIRED", 403);
  }
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return err("INVALID_INPUT", 400);
  const r = await run(parsed.data.tool, parsed.data.input, { userId: u.userId, role: u.role });
  return json(r.body, r.status);
}
