import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import * as adminRequests from "@/app/api/admin/admin-requests/route";
import * as aiTools from "@/app/api/admin/ai/tools/route";
import * as audit from "@/app/api/admin/audit/route";
import * as auditVerify from "@/app/api/admin/audit/verify/route";
import * as content from "@/app/api/admin/content/route";
import * as editorial from "@/app/api/admin/editorial/route";
import * as engines from "@/app/api/admin/engines/route";
import * as importRoute from "@/app/api/admin/import/route";
import * as kpis from "@/app/api/admin/kpis/route";
import * as review from "@/app/api/admin/review/route";
import * as settings from "@/app/api/admin/settings/route";
import * as users from "@/app/api/admin/users/route";
import * as usersExport from "@/app/api/admin/users/export/route";
import * as visualQueue from "@/app/api/admin/visual-queue/route";
import { PATCH as accountPatch } from "@/app/api/account/route";
import { POST as authPost } from "@/app/api/auth/[action]/route";
import { STEP_UP, authCtx, call, db, setEnv, signIn } from "./helpers";

// U3-44: every API route file is in docs/routes-inventory.csv; every admin route refuses a learner and an anonymous caller;
// a "role" field in an update body is ignored. Source of the CSV: docs/routes-inventory.csv (path, kind, methods, file, auth, ...).

const ROOT = new URL("../", import.meta.url);
const COLUMNS = ["path", "kind", "methods", "file", "auth", "permission", "mfa_required", "same_origin_writes", "rate_limited", "notes"];
type Row = Record<(typeof COLUMNS)[number], string>;

const rows: Row[] = readFileSync(new URL("docs/routes-inventory.csv", ROOT), "utf8").split("\n").filter((l) => l.trim()).slice(1)
  .map((line) => {
    const cells = line.split(","); // the CSV has no quoted fields and no commas inside a field
    if (cells.length !== COLUMNS.length) throw new Error(`routes-inventory.csv: ${cells.length} fields instead of ${COLUMNS.length} in: ${line}`);
    return Object.fromEntries(COLUMNS.map((c, i) => [c, cells[i]])) as Row;
  });
const apiRows = rows.filter((r) => r.kind === "api");

/** "admin" applies to every method; "GET:staff|POST:signed-in" is per method. */
const authFor = (r: Row, method: string) => {
  if (!r.auth.includes(":")) return r.auth;
  return r.auth.split("|").map((p) => p.split(":")).find(([m]) => m === method)?.[1];
};

const ROOT_DIR = fileURLToPath(ROOT);
/** "app/api/admin/users/route.ts" -> "/api/admin/users" */
const urlOf = (file: string) => "/" + file.replace(/^app\//, "").replace(/\/route\.ts$/, "");
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(join(dir, d.name)) : d.name === "route.ts" ? [join(dir, d.name)] : []);
const routeFiles = walk(join(ROOT_DIR, "app/api")).map((p) => relative(ROOT_DIR, p).split(sep).join("/")).sort();

describe("routes inventory", () => {
  it("lists every app/api route file, and nothing else", () => {
    expect(apiRows.map((r) => r.file).sort()).toEqual(routeFiles);
    expect(new Set(apiRows.map((r) => r.path)).size).toBe(apiRows.length);
  });
  it("each row has the path of its file and the methods the file exports", () => {
    for (const r of apiRows) {
      expect(r.path, r.file).toBe(urlOf(r.file));
      const exported = [...readFileSync(new URL(r.file, ROOT), "utf8").matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]).sort();
      expect(r.methods.split("|").sort(), r.file).toEqual(exported);
    }
  });
  it("uses only known values in the auth, MFA and same-origin columns", () => {
    for (const r of rows) {
      for (const level of r.auth.split("|").map((p) => p.split(":").pop())) expect(["public", "signed-in", "staff", "admin"], r.path).toContain(level);
      expect(["y", "n"], r.path).toContain(r.mfa_required);
      expect(["y", "n", "-"], r.path).toContain(r.same_origin_writes);
    }
    // a route that writes must say whether it checks the origin
    for (const r of apiRows) if (r.methods.split("|").some((m) => m !== "GET")) expect(r.same_origin_writes, r.path).toBe("y");
  });
});

// Static imports keep the route modules visible to the bundler. The key is the file column.
const MODULES: Record<string, Record<string, unknown>> = {
  "app/api/admin/admin-requests/route.ts": adminRequests, "app/api/admin/ai/tools/route.ts": aiTools, "app/api/admin/audit/route.ts": audit, "app/api/admin/audit/verify/route.ts": auditVerify, "app/api/admin/content/route.ts": content,
  "app/api/admin/editorial/route.ts": editorial, "app/api/admin/engines/route.ts": engines, "app/api/admin/import/route.ts": importRoute,
  "app/api/admin/kpis/route.ts": kpis, "app/api/admin/review/route.ts": review, "app/api/admin/settings/route.ts": settings,
  "app/api/admin/users/route.ts": users, "app/api/admin/users/export/route.ts": usersExport, "app/api/admin/visual-queue/route.ts": visualQueue,
};
// A body that would be accepted if the guard let it through. The guard must stop it first.
const BODY = { id: "x", contentId: "x", role: "admin", decision: "APPROVE", note: "a note that is long enough", key: "feature.game_enabled", value: false, offset: 0, limit: 1, ...STEP_UP };
const adminFiles = apiRows.filter((r) => r.file.startsWith("app/api/admin/"));

async function hit(file: string, method: string): Promise<Response> {
  const handler = MODULES[file][method] as (req: NextRequest) => Promise<Response>;
  const writes = method !== "GET";
  return handler(call(method, urlOf(file), writes ? BODY : undefined));
}

describe("authorization matrix: admin routes", () => {
  it("covers every admin route file with a module", () => {
    expect(adminFiles.length).toBeGreaterThan(0);
    for (const r of adminFiles) expect(MODULES[r.file], r.file).toBeDefined();
    expect(Object.keys(MODULES).sort()).toEqual(adminFiles.map((r) => r.file).sort());
  });
  it("an anonymous caller gets 401 or 403 on every method of every admin route", async () => {
    for (const r of adminFiles) for (const m of r.methods.split("|")) {
      expect([401, 403], `${m} ${r.path}`).toContain((await hit(r.file, m)).status);
    }
  });
  it("a learner gets 401 or 403 on every method of every admin route", async () => {
    await signIn("learner");
    for (const r of adminFiles) for (const m of r.methods.split("|")) {
      expect([401, 403], `${m} ${r.path}`).toContain((await hit(r.file, m)).status);
    }
  });
  it("a reviewer gets 401 or 403 on every method of every admin-level route", async () => {
    await signIn("reviewer");
    for (const r of adminFiles) for (const m of r.methods.split("|")) {
      if (authFor(r, m) !== "admin") continue;
      expect([401, 403], `${m} ${r.path}`).toContain((await hit(r.file, m)).status);
    }
  });
  it("a refused learner changed nothing: no user changed role and no setting was written", async () => {
    const u = await signIn("learner");
    const counts = async () => Promise.all(["settings", "content_items", "reviews", "content_revisions", "admin_requests"].map(
      async (t) => (await db().prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())?.n));
    const before = await counts();
    for (const r of adminFiles) for (const m of r.methods.split("|")) await hit(r.file, m);
    expect(await counts()).toEqual(before);
    expect((await db().prepare("SELECT role FROM users WHERE id=?").bind(u.id).first<{ role: string }>())?.role).toBe("learner");
  });
  // Gap found while reading the routes: the settings route refuses without writing an ADMIN_DENIED audit row, unlike every other admin route.
  it.todo("GET and PUT /api/admin/settings write an ADMIN_DENIED audit row for a refused signed-in caller (not written today)");
});

describe("mass assignment: a role field in an update body is ignored", () => {
  const roleOf = async (id: string) => (await db().prepare("SELECT role FROM users WHERE id=?").bind(id).first<{ role: string }>())?.role;
  const nameOf = async (id: string) => (await db().prepare("SELECT display_name AS n FROM users WHERE id=?").bind(id).first<{ n: string }>())?.n;

  it("PATCH /api/account renames and does not change the role", async () => {
    const u = await signIn("learner");
    const res = await accountPatch(call("PATCH", "/api/account", { name: "Renamed User", role: "admin", isAdmin: true, suspended_at: null }));
    expect(res.status).toBe(200);
    expect(await nameOf(u.id)).toBe("Renamed User");
    expect(await roleOf(u.id)).toBe("learner");
  });
  it("PATCH /api/account with only a role changes nothing", async () => {
    const u = await signIn("learner");
    const res = await accountPatch(call("PATCH", "/api/account", { role: "admin" }));
    expect(res.status).toBe(400);
    expect(await roleOf(u.id)).toBe("learner");
  });
  it("POST /api/auth/register ignores a role field", async () => {
    setEnv("REGISTRATION_MODE", "open");
    const res = await authPost(call("POST", "/api/auth/register", { email: "mass@example.test", password: "a-long-password-1", name: "Mass Test", role: "admin" }), authCtx("register"));
    expect(res.status).toBe(201);
    expect((await db().prepare("SELECT role FROM users WHERE email='mass@example.test'").first<{ role: string }>())?.role).toBe("learner");
  });
  it("/api/me has no write method, so there is nothing to assign", () => {
    const me = apiRows.find((r) => r.path === "/api/me")!;
    expect(me.methods).toBe("GET");
  });
});
