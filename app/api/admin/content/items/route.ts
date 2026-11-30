import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { getCurrentUser, isReviewer } from "@/app/auth";
import { auditAdminDenied } from "@/lib/audit-denied";

const NO_STORE = { "Cache-Control": "no-store" };
const PAGE_SIZE = 25;
const err = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

const query = z.object({
  status: z.string().min(1).max(40).regex(/^[A-Z_]+$/).optional(),
  world: z.string().min(1).max(80).optional(),
  page: z.string().regex(/^\d{1,5}$/).transform(Number).pipe(z.number().int().min(1)).optional(),
});

type Row = { id: string; title: string; world: string; status: string; revision: number; ai_assisted: number; updated_at: string | null };

/**
 * GET ?status=&world=&page=: one page of content items (no body text), newest edit first, with the status and world values
 * that exist (for the filters). Read-only. Staff with a verified MFA session (the same isReviewer guard as /api/admin/content).
 * The text is opened one item at a time through /api/admin/content?id=, which also lists the revisions.
 */
export async function GET(req: NextRequest) {
  const u = await getCurrentUser();
  if (!isReviewer(u)) {
    await auditAdminDenied(req, "/api/admin/content/items");
    return err("REVIEWER_ACCESS_REQUIRED", 403);
  }
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const q = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.success) return err("INVALID_INPUT", 400);
  const where: string[] = [], args: (string | number)[] = [];
  if (q.data.status) { where.push("status=?"); args.push(q.data.status); }
  if (q.data.world) { where.push("world=?"); args.push(q.data.world); }
  const w = where.length ? " WHERE " + where.join(" AND ") : "";
  const page = q.data.page ?? 1;
  const rows = (await db.prepare(`SELECT id,title,world,status,revision,ai_assisted,updated_at FROM content_items${w} ORDER BY updated_at DESC, id LIMIT ? OFFSET ?`)
    .bind(...args, PAGE_SIZE, (page - 1) * PAGE_SIZE).all<Row>()).results;
  const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM content_items${w}`).bind(...args).first<{ n: number }>())?.n ?? 0);
  const statuses = (await db.prepare("SELECT DISTINCT status AS v FROM content_items ORDER BY status LIMIT 50").all<{ v: string }>()).results.map((r) => r.v);
  const worlds = (await db.prepare("SELECT DISTINCT world AS v FROM content_items ORDER BY world LIMIT 100").all<{ v: string }>()).results.map((r) => r.v);
  return NextResponse.json({
    items: rows.map((r) => ({ id: r.id, title: r.title, world: r.world, status: r.status, revision: r.revision, aiAssisted: r.ai_assisted === 1, updatedAt: r.updated_at })),
    total, page, pageSize: PAGE_SIZE, statuses, worlds,
  }, { headers: NO_STORE });
}
