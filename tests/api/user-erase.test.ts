import { describe, expect, it } from "vitest";
import { PUT as usersPut } from "@/app/api/admin/users/route";
import { DELETE as accountDelete } from "@/app/api/account/route";
import { EVIL, PASSWORD, STEP_UP, call, count, db, seedUser, signIn } from "../helpers";
import { env } from "cloudflare:workers";
import { ERASE_TABLES, eraseUser } from "@/lib/erase-user";

const put = (body: unknown, o = {}) => usersPut(call("PUT", "/api/admin/users", body, o));
const erase = (id: string, confirmEmail: string, extra: object = STEP_UP, o = {}) => put({ id, erase: true, confirmEmail, ...extra }, o);
const exists = async (id: string) => (await count("SELECT COUNT(*) AS n FROM users WHERE id=?", id)) === 1;
const blockAudit = () => db().prepare("CREATE TRIGGER audit_block BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'AUDIT_TEST_BLOCK'); END").run();

describe("admin erases an account on request (N-18c)", () => {
  it("access: no session, learner and reviewer get 403; cross-origin 403 BAD_ORIGIN; nothing is deleted", async () => {
    const t = await seedUser("learner", "t1@example.test");
    expect((await erase(t.id, t.email)).status).toBe(403);
    await signIn("learner");
    expect((await erase(t.id, t.email)).status).toBe(403);
    await signIn("reviewer");
    expect((await erase(t.id, t.email)).status).toBe(403);
    await signIn("admin");
    const r = await erase(t.id, t.email, STEP_UP, EVIL);
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("BAD_ORIGIN");
    expect(await exists(t.id)).toBe(true);
  });
  it("needs step-up: no password 400, wrong password 403", async () => {
    await signIn("admin");
    const t = await seedUser("learner");
    expect((await erase(t.id, t.email, { reason: STEP_UP.reason })).status).toBe(400);
    expect((await erase(t.id, t.email, { password: "wrong-password", reason: STEP_UP.reason })).status).toBe(403);
    expect(await exists(t.id)).toBe(true);
  });
  it("refuses self (403), an admin target (409) and an unknown id (404)", async () => {
    const a = await signIn("admin");
    const self = await erase(a.id, a.email);
    expect(self.status).toBe(403);
    expect((await self.json()).error).toBe("SELF_ERASE_REFUSED");
    const a2 = await seedUser("admin");
    const other = await erase(a2.id, a2.email);
    expect(other.status).toBe(409);
    expect((await other.json()).error).toBe("ADMIN_ERASE_REFUSED");
    expect((await erase("nope", "x@example.test")).status).toBe(404);
    expect(await exists(a2.id)).toBe(true);
  });
  it("the typed email must match (400 EMAIL_MISMATCH); case and spaces do not matter", async () => {
    await signIn("admin");
    const t = await seedUser("learner", "match@example.test");
    const bad = await erase(t.id, "other@example.test");
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("EMAIL_MISMATCH");
    expect(await exists(t.id)).toBe(true);
    expect((await erase(t.id, "  MATCH@example.test ")).status).toBe(200);
    expect(await exists(t.id)).toBe(false);
  });
  it("deletes the user and their learning data, keeps one ACCOUNT_DELETED row with no email", async () => {
    const a = await signIn("admin");
    const t = await seedUser("learner", "gone@example.test");
    await db().prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES('s-gone',?,?)").bind(t.id, Date.now() + 100000).run();
    await db().prepare("INSERT INTO point_ledger(id,user_id,question_id,kind,delta,attempt_id) VALUES('p-gone',?,'t01','FIRST_CORRECT',1,'a-gone')").bind(t.id).run();
    expect((await erase(t.id, t.email)).status).toBe(200);
    expect(await exists(t.id)).toBe(false);
    expect(await count("SELECT COUNT(*) AS n FROM sessions WHERE user_id=?", t.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM point_ledger WHERE user_id=?", t.id)).toBe(0);
    const row = await db().prepare("SELECT actor_id,actor_role,reason,detail_json FROM audit_events WHERE action='ACCOUNT_DELETED' AND target_id=?").bind(t.id).first<{ actor_id: string; actor_role: string; reason: string; detail_json: string }>();
    expect(row).toMatchObject({ actor_id: a.id, actor_role: "admin", reason: STEP_UP.reason });
    expect(JSON.parse(row!.detail_json)).toEqual({ by: "admin", role: "learner" });
    expect(row!.detail_json).not.toContain("gone@example.test");
  });
  it("closes an open promotion request for the erased user", async () => {
    await signIn("admin");
    await seedUser("admin");
    const t = await seedUser("learner");
    expect((await put({ id: t.id, role: "admin", ...STEP_UP })).status).toBe(202);
    expect((await erase(t.id, t.email)).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM admin_requests WHERE target_id=? AND status='PENDING'", t.id)).toBe(0);
  });
  it("no audit row means nothing is deleted (503 AUDIT_UNAVAILABLE)", async () => {
    await signIn("admin");
    const t = await seedUser("learner");
    await blockAudit();
    const r = await erase(t.id, t.email);
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe("AUDIT_UNAVAILABLE");
    expect(await exists(t.id)).toBe(true);
  });
});

describe("self-delete still uses the shared erase (N-18c)", () => {
  it("a learner deletes their own account; the audit row is from system", async () => {
    const u = await signIn("learner");
    const r = await accountDelete(call("DELETE", "/api/account", { password: PASSWORD }) as never);
    expect(r.status).toBe(200);
    expect(await exists(u.id)).toBe(false);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action='ACCOUNT_DELETED' AND target_id=? AND actor_id='system'", u.id)).toBe(1);
  });
});

describe("erase follow-ups (PR #24 review)", () => {
  it("empties every erase table for the user and removes rate-limit rows keyed by the exact id or email", async () => {
    const a = await signIn("admin");
    const t = await seedUser("learner", "rl@example.test");
    const other = await seedUser("learner", "xrl@example.test");
    const later = Date.now() + 100000;
    for (const k of [`login:1.2.3.4:rl@example.test`, `pwreset:email:rl@example.test`, `stepupfail:${t.id}`, `login:1.2.3.4:xrl@example.test`, `del:${other.id}`]) {
      await db().prepare("INSERT INTO rate_limits(key,count,reset_at) VALUES(?,1,?)").bind(k, later).run();
    }
    expect((await erase(t.id, t.email)).status).toBe(200);
    for (const table of ERASE_TABLES) expect(await count(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id=?`, t.id)).toBe(0);
    const left = (await db().prepare("SELECT key FROM rate_limits ORDER BY key").all<{ key: string }>()).results.map((r) => r.key);
    // The acting admin keeps their own step-up counter row; only the erased user and exact matches go.
    expect(left).toEqual([`del:${other.id}`, "login:1.2.3.4:xrl@example.test", `stepupfail:${a.id}`].sort());
  });
  it("self-delete with no audit row deletes nothing (503)", async () => {
    const u = await signIn("learner");
    await blockAudit();
    const r = await accountDelete(call("DELETE", "/api/account", { password: PASSWORD }) as never);
    expect(r.status).toBe(503);
    expect(await exists(u.id)).toBe(true);
  });
  it("the in-batch guard stops an admin erase if the account is an admin by then, and nothing is deleted", async () => {
    await signIn("admin");
    const a2 = await seedUser("admin");
    const D = env.DB as unknown as D1Database;
    await expect(eraseUser(D, a2.id, { actorId: "x", actorRole: "admin", source: "test", notAdmin: true })).rejects.toThrow(/integer overflow/i);
    expect(await exists(a2.id)).toBe(true);
  });
});

describe("ERASE_TABLES matches the schema (PR #24 judges)", () => {
  it("every table with a user_id column is in ERASE_TABLES, and every ERASE_TABLES entry has one", async () => {
    const tables = (await db().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'").all<{ name: string }>()).results.map((r) => r.name);
    const withUserId: string[] = [];
    for (const t of tables) {
      const cols = (await db().prepare(`SELECT name FROM pragma_table_info('${t}')`).all<{ name: string }>()).results.map((c) => c.name);
      if (cols.includes("user_id")) withUserId.push(t);
    }
    expect(withUserId.length).toBeGreaterThanOrEqual(10);
    expect([...withUserId].sort()).toEqual([...ERASE_TABLES].sort());
  });
});
