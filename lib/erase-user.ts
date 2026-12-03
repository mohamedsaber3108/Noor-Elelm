/**
 * Erase one account and its personal learning data (N-18c). One batch with its audit row: all or nothing.
 *
 * Used by self-delete (app/api/account DELETE, actor "system") and by an admin acting on the user's request
 * (PUT /api/admin/users {id, erase, confirmEmail, password, reason}). Staff work records (reviews, content
 * revisions, audit rows) stay: they are the editorial and legal record, not the user's learning data.
 * Open promotion requests for the user are closed as EXPIRED, and rate-limit rows keyed by the user id or email go.
 * The audit row never holds the email.
 */
import { clientIp } from "@/app/auth";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";

type Audit = { actorId: string; actorRole: string; source: string; reason?: string; detail?: Record<string, string>; notAdmin?: boolean };
type Actor = { userId: string; role: string };
type Result = { ok: true } | { ok: false; error: string; status: number };

/** Tables keyed by user_id that are cleared for the user. The users row goes last. Fixed names only. */
export const ERASE_TABLES = [
  "sessions", "user_mfa", "mfa_recovery_codes", "auth_tokens", "bookmarks", "progress",
  "quiz_served", "quiz_attempts", "point_ledger", "redemptions", "events",
] as const;

export async function eraseUser(db: D1Database, id: string, a: Audit): Promise<boolean> {
  return runAudited(db, async () => [
    // Admin erase only: stop the whole batch (rollback) if the account is an admin by now.
    ...(a.notAdmin ? [db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin') THEN abs(-9223372036854775808) ELSE 1 END AS ok").bind(id)] : []),
    ...ERASE_TABLES.map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id=?`).bind(id)),
    db.prepare("UPDATE admin_requests SET status='EXPIRED' WHERE target_id=? AND status='PENDING'").bind(id),
    // Rate-limit rows whose key ENDS with ":" + the user id or ":" + the email (login, reset, step-up, delete limits).
    db.prepare("DELETE FROM rate_limits WHERE substr(key, -1 - length(?1)) = ':' || ?1 OR substr(key, -1 - length((SELECT lower(email) FROM users WHERE id=?1))) = ':' || (SELECT lower(email) FROM users WHERE id=?1)").bind(id),
    // Admin erase also guards the final delete; the guard statement above has already rolled back an admin target.
    db.prepare(a.notAdmin ? "DELETE FROM users WHERE id=? AND role != 'admin'" : "DELETE FROM users WHERE id=?").bind(id),
    await auditStatement(db, { actorId: a.actorId, actorRole: a.actorRole, action: "ACCOUNT_DELETED", targetId: id, detail: a.detail, source: a.source, reason: a.reason }),
  ]);
}

/**
 * An admin erases another account on that user's request. The caller has checked admin, origin, step-up and that
 * the target is not the caller. Admin accounts are refused (demote first). The typed email must match the account.
 */
export async function adminErase(db: D1Database, req: Request, admin: Actor, id: string, confirmEmail: string, reason: string): Promise<Result> {
  const t = await db.prepare("SELECT email,role FROM users WHERE id=?").bind(id).first<{ email: string; role: string }>();
  if (!t) return { ok: false, error: "NOT_FOUND", status: 404 };
  if (t.role === "admin") return { ok: false, error: "ADMIN_ERASE_REFUSED", status: 409 };
  if (confirmEmail.trim().toLowerCase() !== t.email.toLowerCase()) return { ok: false, error: "EMAIL_MISMATCH", status: 400 };
  try {
    const done = await eraseUser(db, id, {
      actorId: admin.userId, actorRole: admin.role, source: clientIp(req), reason, detail: { by: "admin", role: t.role }, notAdmin: true,
    });
    return done ? { ok: true } : { ok: false, error: AUDIT_UNAVAILABLE, status: 503 };
  } catch (e) {
    // The account became an admin after the check above: the guard stopped the batch and nothing was deleted.
    if (/integer overflow/i.test(String(e instanceof Error ? e.message : e))) return { ok: false, error: "ADMIN_ERASE_REFUSED", status: 409 };
    throw e;
  }
}
