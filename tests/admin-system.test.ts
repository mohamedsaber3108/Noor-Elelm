import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/admin/system/route";
import { ADMIN_NAV, visibleNav } from "@/lib/admin-shell";
import { isKnownRoute } from "@/lib/routes";
import { ENV_AR, shortSha, SYSTEM_TEXT } from "@/components/admin-system";
import { cspModeFrom, ENVIRONMENTS, environmentFrom, EXPECTED_MIGRATION, EXPECTED_MIGRATION_COUNT, readMigrations, revisionFrom } from "@/lib/system-status";
import { call, count, db, setEnv, signIn } from "./helpers";

// NOOR-ADM-05 (matrix A14, order 019 sec 11): read-only system status from real values; unknown says unknown.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const get = () => GET(call("GET", "/api/admin/system"));
const sqlFiles = readdirSync(new URL("../drizzle/", import.meta.url)).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();

describe("pure parts", () => {
  it("the expected migration is the newest file this build ships", () => {
    expect(EXPECTED_MIGRATION).toBe(sqlFiles.at(-1)!.replace(/\.sql$/, ""));
    expect(EXPECTED_MIGRATION_COUNT).toBe(sqlFiles.length);
  });
  it("revision only from the build (BUILD_REVISION) and only when it looks like a git sha; a hand-set REVISION is ignored", () => {
    expect(revisionFrom({ BUILD_REVISION: "762702E9ac16bfb99b2ec7c0dab31f9f322d788a" })).toBe("762702e9ac16bfb99b2ec7c0dab31f9f322d788a");
    expect(revisionFrom({ BUILD_REVISION: "762702e" })).toBe("762702e");
    for (const bad of [undefined, "", "main", "<script>", "abc", 42]) expect(revisionFrom({ BUILD_REVISION: bad }), String(bad)).toBeNull();
    expect(revisionFrom({ REVISION: "762702e" })).toBeNull();
  });
  it("environment is one of a fixed set, anything else is other, and every value has an Arabic label (PR 53 UX)", () => {
    expect(environmentFrom({})).toBe("production");
    expect(environmentFrom({ APP_ENV: " Staging " })).toBe("staging");
    expect(environmentFrom({ APP_ENV: "<b>prod-eu</b>" })).toBe("other");
    for (const e of [...ENVIRONMENTS, "other" as const]) expect(ENV_AR[e], e).toMatch(/^[\u0600-\u06FF ]+$/);
    expect(cspModeFrom({})).toBe("report-only");
    expect(cspModeFrom({ CSP_MODE: "ENFORCE" })).toBe("enforce");
    expect(cspModeFrom({ CSP_MODE: "yes" })).toBe("report-only");
  });
});

describe("migrations", () => {
  it("no d1_migrations table (this test database): unknown, never up to date", async () => {
    const m = await readMigrations(db() as unknown as D1Database);
    expect(m).toMatchObject({ applied_latest: null, applied_count: null, state: "unknown", note: "NO_MIGRATIONS_TABLE", expected: EXPECTED_MIGRATION });
  });
  it("with the table wrangler writes: up to date only when the newest applied is the newest shipped", async () => {
    await db().prepare("CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)").run();
    for (const f of sqlFiles.slice(0, -1)) await db().prepare("INSERT INTO d1_migrations(name) VALUES(?)").bind(f).run();
    let m = await readMigrations(db() as unknown as D1Database);
    expect(m).toMatchObject({ applied_latest: sqlFiles.at(-2)!.replace(/\.sql$/, ""), applied_count: sqlFiles.length - 1, state: "behind", note: null });
    await db().prepare("INSERT INTO d1_migrations(name) VALUES(?)").bind(sqlFiles.at(-1)!).run();
    m = await readMigrations(db() as unknown as D1Database);
    expect(m).toMatchObject({ applied_latest: EXPECTED_MIGRATION, applied_count: sqlFiles.length, state: "up_to_date" });
    // a newer one applied than this build ships (after a rollback): ahead, not behind (PR 53 review)
    await db().prepare("INSERT INTO d1_migrations(name) VALUES(?)").bind("9999_future.sql").run();
    m = await readMigrations(db() as unknown as D1Database);
    expect(m).toMatchObject({ applied_latest: "9999_future", state: "ahead" });
  });
});

describe("GET /api/admin/system", () => {
  it("admin: 200, no-store, real values, and nothing secret", async () => {
    await signIn("admin");
    setEnv("BUILD_REVISION", "762702e");
    setEnv("CSP_MODE", undefined);
    try {
      const res = await get();
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const j = await res.json();
      expect(Object.keys(j).sort()).toEqual(["database", "environment", "flags", "generated_at", "migrations", "modules", "revision", "security"]);
      expect(j.revision).toBe("762702e");
      expect(Object.keys(j.database)).toEqual(["ms_approx"]);
      expect(Number.isInteger(j.database.ms_approx)).toBe(true);
      expect(j.security).toEqual({ csp: "report-only" });
      expect(j.flags.map((f: { key: string }) => f.key).sort()).toEqual(["admin.ai_enabled", "events.enabled", "feature.corrections_enabled", "feature.game_enabled"]);
      expect(j.flags.find((f: { key: string }) => f.key === "admin.ai_enabled")).toMatchObject({ on: false, is_default: true });
      expect(j.modules.length).toBeGreaterThan(0);
      expect(JSON.stringify(j)).not.toMatch(/password|secret|token|@example/i);
    } finally { setEnv("BUILD_REVISION", undefined); }
  });
  it("a flag an admin turned on shows on and not default", async () => {
    await signIn("admin");
    await db().prepare("INSERT INTO settings(key,value) VALUES(?,?)").bind("admin.ai_enabled", "true").run();
    const j = await (await get()).json();
    expect(j.flags.find((f: { key: string }) => f.key === "admin.ai_enabled")).toMatchObject({ on: true, is_default: false });
  });
  it("when the settings table cannot be read, switches are unknown, never off (PR 53 review)", async () => {
    await signIn("admin");
    await db().prepare("ALTER TABLE settings RENAME COLUMN value TO value_x").run();
    const j = await (await get()).json();
    expect(j.flags.length).toBe(4);
    for (const f of j.flags) expect(f).toMatchObject({ on: null, is_default: null });
  });
  it("without a revision it says null, not a made-up value", async () => {
    await signIn("admin");
    expect((await (await get()).json()).revision).toBeNull();
  });
  it("anonymous, learner and reviewer get 403 ADMIN_ACCESS_REQUIRED, and the staff refusal is audited", async () => {
    let res = await get();
    expect([res.status, (await res.json()).error]).toEqual([403, "ADMIN_ACCESS_REQUIRED"]);
    await signIn("learner");
    expect((await get()).status).toBe(403);
    const r = await signIn("reviewer");
    res = await get();
    expect([res.status, (await res.json()).error]).toEqual([403, "ADMIN_ACCESS_REQUIRED"]);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=? AND actor_id=?", "ADMIN_DENIED", r.id)).toBe(1);
  });
});

describe("page and wiring", () => {
  it("/admin/system is a known route, in the shell route chain, and in the nav for admin only", () => {
    expect(isKnownRoute(["admin", "system"])).toBe(true);
    expect(read("components/experience.tsx")).toContain("else if(path===\u0027/admin/system\u0027)page=<AdminSystem/>;");
    expect(ADMIN_NAV.find((i) => i.href === "/admin/system")!.label).toBe("حالة النظام");
    expect(visibleNav("admin").map((i) => i.href)).toContain("/admin/system");
    expect(visibleNav("reviewer").map((i) => i.href)).not.toContain("/admin/system");
  });
  it("the page uses AdminShell and AdminState, says when a value is unknown, and types no number of its own", () => {
    const c = read("components/admin-system.tsx");
    expect(c).toContain("<AdminShell>");
    expect(c).toContain("<AdminState kind=\"error\" onRetry={load} />");
    expect(c).toContain("data.revision ? <Sha sha={data.revision} /> : T.unknown");
    expect(c).toContain("<bdi dir=\"ltr\" title={sha} aria-hidden=\"true\">{shortSha(sha)}</bdi><span style={SR_ONLY} dir=\"ltr\">{sha}</span>");
    expect(c).toMatch(/const SR_ONLY = \{ position: "absolute", width: 1, height: 1,[^}]*clip: "rect\(0 0 0 0\)"/);
    expect(c).toContain("<bdi dir=\"ltr\">{children}</bdi>");
    expect(c).toContain("value={<Code>{m.expected}</Code>}");
    expect(c).toContain("<Row label=\"البيئة\" value={ENV_AR[data.environment]} />");
    expect(c).toContain("m.state === \"unknown\" ? T.unknown");
    expect(c).toContain("f.on === null ? T.unknown");
    expect(c).not.toContain("لا تعمل");
    // numbers on the page only come from the data: no digit in any page text, and every shown count goes through fmt()
    for (const v of Object.values(SYSTEM_TEXT)) expect(v).not.toMatch(/[0-9\u0660-\u0669]/);
    expect(c).toContain("fmt(data.database.ms_approx)");
    expect(c).toContain("fmt(m.expected_count)");
  });
});

describe("build revision wiring (PR 53 follow-up)", () => {
  it("vite.config.ts turns the release REVISION file into the BUILD_REVISION var, only when it is a git sha", () => {
    const v = read("vite.config.ts");
    expect(v).toContain("existsSync(\"REVISION\") ? readFileSync(\"REVISION\", \"utf8\").trim().toLowerCase() : \"\"");
    expect(v).toContain("/^[0-9a-f]{7,40}$/.test(buildRevision) ? { vars: { BUILD_REVISION: buildRevision } } : {}");
    expect(v).toContain("...revisionVars,");
  });
  it("the deploy script writes REVISION into the release before it builds", () => {
    const d = read("deploy/ec2/deploy.sh");
    const write = d.indexOf("tee \"$rel/REVISION\""), build = d.indexOf("pnpm build");
    expect(write).toBeGreaterThan(-1);
    expect(build).toBeGreaterThan(write);
  });
});

describe("short sha and the deploy script check (PR 54 notes)", () => {
  it("shows the first 12 characters of a sha, which fits a phone line, and keeps short ones whole", () => {
    expect(shortSha("36c6ef3d8707385b55bc368fa20fb09c7f5873b2")).toBe("36c6ef3d8707");
    expect(shortSha("762702e")).toBe("762702e");
  });
  it("DEPLOY_EC2.md tells the operator to compare the installed noor-deploy with the repo copy before a release", () => {
    const d = read("DEPLOY_EC2.md");
    expect(d).toContain("Check the installed deploy script before a release.");
    expect(d).toContain("git --git-dir=/srv/git/noor-al-ilm.git show main:deploy/ec2/deploy.sh \u007c sudo cmp - /usr/local/sbin/noor-deploy");
    const block = d.slice(d.indexOf("Check the installed deploy script"), d.indexOf("## Domain and HTTPS"));
    expect(block).not.toMatch(/<commit>|<sha>/); // safe to paste
    expect(block).toContain("the page can show unknown after this release");
  });
});
