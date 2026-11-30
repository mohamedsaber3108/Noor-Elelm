import { NextRequest, NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { clientIp, getCurrentUser, isAdmin, sameOrigin } from "@/app/auth";
import { apiError } from "@/lib/api-error";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";
import { auditAdminDenied } from "@/lib/audit-denied";
import { ROLES } from "@/lib/rbac";
import { stepUp } from "@/lib/step-up";
import { requestPromotion } from "@/lib/admin-requests";
import { setStaffNote, setSuspended } from "@/lib/user-admin";
import { adminErase } from "@/lib/erase-user";

const err = (error: string, status: number) => apiError(error, status);
const PAGE = 25;

async function adminOnly() {
  const u = await getCurrentUser();
  return isAdmin(u) ? u : null;
}

/** GET ?q=&page= -> user list plus platform statistics. */
export async function GET(req: NextRequest) {
  const admin = await adminOnly();
  if (!admin) { await auditAdminDenied(req, "/api/admin/users"); return err("ADMIN_ACCESS_REQUIRED", 403); }
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 80).toLowerCase();
  const page = Math.max(1, Math.min(10_000, Number(req.nextUrl.searchParams.get("page")) || 1));
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const [users, total, stats] = await Promise.all([
    db.prepare(
      "SELECT u.id,u.email,u.display_name AS name,u.role,u.created_at AS createdAt,u.last_login_at AS lastLoginAt,u.suspended_at AS suspendedAt,u.staff_note AS staffNote," +
        "COALESCE((SELECT SUM(delta) FROM point_ledger p WHERE p.user_id=u.id),0) AS coins, " +
        // U3-04: the page shows how many sessions "end sessions" will close before the admin confirms.
        "(SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>?5) AS activeSessions " +
        "FROM users u WHERE (?1='' OR lower(u.email) LIKE ?2 ESCAPE '\\' OR lower(u.display_name) LIKE ?2 ESCAPE '\\') " +
        "ORDER BY u.created_at DESC LIMIT ?3 OFFSET ?4",
    ).bind(q, like, PAGE, (page - 1) * PAGE, Date.now()).all(),
    db.prepare("SELECT COUNT(*) AS n FROM users u WHERE (?1='' OR lower(u.email) LIKE ?2 ESCAPE '\\' OR lower(u.display_name) LIKE ?2 ESCAPE '\\')").bind(q, like).first<{ n: number }>(),
    db.batch([
      db.prepare("SELECT COUNT(*) AS n FROM users"),
      db.prepare("SELECT COUNT(*) AS n FROM users WHERE created_at>=datetime('now','-7 days')"),
      db.prepare("SELECT COUNT(*) AS n FROM users WHERE last_login_at>=datetime('now','-7 days')"),
      db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE expires_at>?").bind(Date.now()),
      db.prepare("SELECT COUNT(*) AS n FROM quiz_attempts"),
      db.prepare("SELECT COUNT(*) AS n FROM quiz_attempts WHERE correct=1"),
      db.prepare("SELECT COALESCE(SUM(delta),0) AS n FROM point_ledger"),
      db.prepare("SELECT COUNT(*) AS n FROM bookmarks"),
      db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='CORRECTION_REPORT'"),
      db.prepare("SELECT COUNT(*) AS n FROM content_items"),
      db.prepare("SELECT COUNT(*) AS n FROM reviews"),
      db.prepare("SELECT role AS k, COUNT(*) AS n FROM users GROUP BY role"),
    ]),
  ]);
  const n = (i: number) => (stats[i].results[0] as { n: number } | undefined)?.n ?? 0;
  return NextResponse.json({
    users: users.results, total: total?.n ?? 0, page, pageSize: PAGE,
    stats: {
      users: n(0), newUsers7d: n(1), activeUsers7d: n(2), activeSessions: n(3), quizAttempts: n(4), quizCorrect: n(5),
      coinsIssued: n(6), bookmarks: n(7), correctionReports: n(8), importedDrafts: n(9), reviews: n(10),
      roles: Object.fromEntries((stats[11].results as { k: string; n: number }[]).map((r) => [r.k, r.n])),
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

const putSchema = z.union([
  z.object({ id: z.string().min(1).max(64), role: z.enum(ROLES), password: z.string().max(200).optional(), reason: z.string().max(1000).optional() }),
  z.object({ id: z.string().min(1).max(64), resetMfa: z.literal(true) }),
  z.object({ id: z.string().min(1).max(64), suspend: z.boolean(), password: z.string().max(200).optional(), reason: z.string().max(1000).optional() }),
  z.object({ id: z.string().min(1).max(64), note: z.string().max(4000) }),
  z.object({ id: z.string().min(1).max(64), erase: z.literal(true), confirmEmail: z.string().max(320), password: z.string().max(200).optional(), reason: z.string().max(1000).optional() }),
]);

/** PUT {id, role, password, reason} changes a user's role after step-up (lib/step-up.ts). PUT {id, resetMfa:true} clears another user's MFA (lost device); the admin needs their own verified MFA session. */
export async function PUT(req: NextRequest) {
  const admin = await adminOnly();
  if (!admin) { await auditAdminDenied(req, "/api/admin/users"); return err("ADMIN_ACCESS_REQUIRED", 403); }
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return err("INVALID_INPUT", 400);
  const { id } = parsed.data;
  if ("resetMfa" in parsed.data) {
    if (id === admin.userId) return err("SELF_RESET_REFUSED", 403);
    const who = await db.prepare("SELECT id FROM users WHERE id=?").bind(id).first();
    if (!who) return err("NOT_FOUND", 404);
    // The target must enrol again at next sign-in: MFA rows, recovery codes and all their sessions go.
    const done = await runAudited(db, async () => [
      db.prepare("DELETE FROM user_mfa WHERE user_id=?").bind(id),
      db.prepare("DELETE FROM mfa_recovery_codes WHERE user_id=?").bind(id),
      db.prepare("DELETE FROM sessions WHERE user_id=?").bind(id),
      await auditStatement(db, { actorId: admin.userId, actorRole: admin.role, action: "MFA_RESET", targetId: id, source: clientIp(req) }),
    ]);
    if (!done) return err(AUDIT_UNAVAILABLE, 503);
    return NextResponse.json({ ok: true });
  }
  if ("erase" in parsed.data) {
    // N-18c: an admin deletes an account on the user's request. Step-up, the typed email must match, never self, never an admin.
    if (id === admin.userId) return err("SELF_ERASE_REFUSED", 403);
    const su = await stepUp(db, req, admin, parsed.data, "/api/admin/users");
    if (!su.ok) return err(su.error, su.status);
    const r = await adminErase(db, req, admin, id, parsed.data.confirmEmail, su.reason);
    return r.ok ? NextResponse.json({ ok: true }) : err(r.error, r.status);
  }
  if ("note" in parsed.data) {
    const r = await setStaffNote(db, req, admin, id, parsed.data.note);
    return r.ok ? NextResponse.json({ ok: true }) : err(r.error, r.status);
  }
  if ("suspend" in parsed.data) {
    // N-18a: suspend or reactivate needs step-up; nobody suspends themselves.
    if (id === admin.userId) return err("SELF_SUSPEND_REFUSED", 403);
    const su = await stepUp(db, req, admin, parsed.data, "/api/admin/users");
    if (!su.ok) return err(su.error, su.status);
    const r = await setSuspended(db, req, admin, id, parsed.data.suspend, su.reason);
    return r.ok ? NextResponse.json({ ok: true }) : err(r.error, r.status);
  }
  const { role } = parsed.data;
  // Step-up (N-15b): every role change, including making an admin, needs the caller password again and a reason.
  const su = await stepUp(db, req, admin, parsed.data, "/api/admin/users");
  if (!su.ok) return err(su.error, su.status);
  const target = await db.prepare("SELECT role,suspended_at FROM users WHERE id=?").bind(id).first<{ role: string; suspended_at: number | null }>();
  if (!target) return err("NOT_FOUND", 404);
  // Demoting a suspended admin removes no active admin, so the guard only applies to active ones.
  if (target.role === "admin" && target.suspended_at == null && role !== "admin") {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND suspended_at IS NULL").first<{ n: number }>();
    if ((n?.n ?? 0) <= 1) return err("LAST_ADMIN", 409);
  }
  // N-15c: from 2 admins on, a promotion to admin is a request that a different admin must approve.
  // With fewer than 2 admins, the one admin promotes with step-up alone and the audit row says single_admin_bootstrap.
  let bootstrap = false;
  if (role === "admin" && target.role !== "admin") {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND suspended_at IS NULL").first<{ n: number }>();
    if ((n?.n ?? 0) >= 2) {
      const r = await requestPromotion(db, req, admin, id, su.reason);
      if (!r.ok) return err(r.error, r.status);
      return NextResponse.json({ ok: true, status: "PENDING_APPROVAL", requestId: r.id }, { status: 202 });
    }
    bootstrap = true;
  }
  const done = await runAudited(db, async () => [
    db.prepare("UPDATE users SET role=? WHERE id=?").bind(role, id),
    await auditStatement(db, { actorId: admin.userId, actorRole: admin.role, action: "ROLE_CHANGED", targetId: id, detail: bootstrap ? { from: target.role, to: role, mode: "single_admin_bootstrap" } : { from: target.role, to: role }, source: clientIp(req), reason: su.reason }),
  ]);
  if (!done) return err(AUDIT_UNAVAILABLE, 503);
  return NextResponse.json({ ok: true });
}

/** DELETE {id} signs a user out everywhere (revokes sessions). */
export async function DELETE(req: NextRequest) {
  const admin = await adminOnly();
  if (!admin) { await auditAdminDenied(req, "/api/admin/users"); return err("ADMIN_ACCESS_REQUIRED", 403); }
  if (!sameOrigin(req)) return err("BAD_ORIGIN", 403);
  const db = env.DB;
  if (!db) return err("DATABASE_UNAVAILABLE", 503);
  const parsed = z.object({ id: z.string().min(1).max(64) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return err("INVALID_INPUT", 400);
  // U3-04: the number shown in the confirm box, the header X-Sessions-Ended and the audit count are the same: sessions a person could
  // still use (expires_at in the future, the count the list shows as activeSessions). Every row of the user is deleted, expired ones too;
  // those are reported apart as expired_removed.
  const now = Date.now();
  const counts = await db.prepare("SELECT COALESCE(SUM(CASE WHEN expires_at>? THEN 1 ELSE 0 END),0) AS active, COUNT(*) AS total FROM sessions WHERE user_id=?")
    .bind(now, parsed.data.id).first<{ active: number; total: number }>();
  const ended = Number(counts?.active ?? 0), expiredRemoved = Number(counts?.total ?? 0) - ended;
  const done = await runAudited(db, async () => [
    db.prepare("DELETE FROM sessions WHERE user_id=?").bind(parsed.data.id),
    await auditStatement(db, { actorId: admin.userId, actorRole: admin.role, action: "SESSIONS_REVOKED", targetId: parsed.data.id, detail: { sessions_ended: ended, expired_removed: expiredRemoved }, source: clientIp(req) }),
  ]);
  if (!done) return err(AUDIT_UNAVAILABLE, 503);
  return NextResponse.json({ ok: true }, { headers: { "X-Sessions-Ended": String(ended) } });
}
