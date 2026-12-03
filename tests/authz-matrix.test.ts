import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import * as adminRequests from "@/app/api/admin/admin-requests/route";
import * as aiTools from "@/app/api/admin/ai/tools/route";
import * as aiProposals from "@/app/api/admin/ai/proposals/route";
import * as aiConfirm from "@/app/api/admin/ai/proposals/[id]/confirm/route";
import * as aiReject from "@/app/api/admin/ai/proposals/[id]/reject/route";
import * as audit from "@/app/api/admin/audit/route";
import * as corrections from "@/app/api/admin/corrections/route";
import * as auditVerify from "@/app/api/admin/audit/verify/route";
import * as content from "@/app/api/admin/content/route";
import * as contentItems from "@/app/api/admin/content/items/route";
import * as editorial from "@/app/api/admin/editorial/route";
import * as engines from "@/app/api/admin/engines/route";
import * as importRoute from "@/app/api/admin/import/route";
import * as kpis from "@/app/api/admin/kpis/route";
import * as events from "@/app/api/admin/events/route";
import * as editorialExport from "@/app/api/admin/editorial/export/route";
import * as system from "@/app/api/admin/system/route";
import * as questions from "@/app/api/admin/questions/route";
import * as review from "@/app/api/admin/review/route";
import * as settings from "@/app/api/admin/settings/route";
import * as users from "@/app/api/admin/users/route";
import * as usersExport from "@/app/api/admin/users/export/route";
import * as visualQueue from "@/app/api/admin/visual-queue/route";
import { PATCH as accountPatch } from "@/app/api/account/route";
import { POST as authPost } from "@/app/api/auth/[action]/route";
import { CATALOGUE, ROLES, ROLE_BUNDLES } from "@/lib/rbac";
import { STEP_UP, authCtx, call, db, setEnv, signIn, signInUnverified } from "./helpers";

// U3-44: every API route file is in docs/routes-inventory.csv; every admin route refuses anonymous callers, staff without verified MFA,
// learners and (on admin-level routes) reviewers with the exact status and error code; allowed roles get through; a "role" field in
// an update body is ignored. Source of the CSV: docs/routes-inventory.csv (path, kind, methods, file, auth, ...).
//
// Roles: lib/rbac.ts has NO "super_admin". The roles are learner, the six editorial roles (researcher, fact_checker, language_editor,
// scholar, publisher, reviewer) and admin, plus anonymous callers. A test below pins that list, so adding a role (for example
// super_admin) fails it and the matrix must be extended on purpose.
//
// What the routes return today (read from each route file): every admin route answers 403 for an anonymous caller too; none answers 401.
// Admin-level routes (CSV auth "admin") answer {error:"ADMIN_ACCESS_REQUIRED"}; staff-level routes (CSV auth "staff", the isReviewer guard)
// answer {error:"REVIEWER_ACCESS_REQUIRED"}. The tests derive the expected code from the CSV auth column.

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
  "app/api/admin/admin-requests/route.ts": adminRequests, "app/api/admin/ai/tools/route.ts": aiTools, "app/api/admin/ai/proposals/route.ts": aiProposals,
  "app/api/admin/ai/proposals/[id]/confirm/route.ts": aiConfirm, "app/api/admin/ai/proposals/[id]/reject/route.ts": aiReject, "app/api/admin/audit/route.ts": audit, "app/api/admin/corrections/route.ts": corrections, "app/api/admin/audit/verify/route.ts": auditVerify, "app/api/admin/content/route.ts": content, "app/api/admin/content/items/route.ts": contentItems,
  "app/api/admin/editorial/route.ts": editorial, "app/api/admin/editorial/export/route.ts": editorialExport, "app/api/admin/engines/route.ts": engines, "app/api/admin/import/route.ts": importRoute,
  "app/api/admin/kpis/route.ts": kpis, "app/api/admin/events/route.ts": events, "app/api/admin/questions/route.ts": questions, "app/api/admin/review/route.ts": review, "app/api/admin/settings/route.ts": settings, "app/api/admin/system/route.ts": system,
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
  /**
   * Exact refusal: status 403 and the code of the guard (admin-level: ADMIN_ACCESS_REQUIRED; staff-level: REVIEWER_ACCESS_REQUIRED).
   * The question bank is staff-level (editorial roles hold quiz.manage) but its guard answers ADMIN_ACCESS_REQUIRED, so it is listed here.
   */
  const CODE_OVERRIDE: Record<string, string> = { "/api/admin/questions": "ADMIN_ACCESS_REQUIRED" };
  const expectDenied = async (who: string, r: Row, m: string) => {
    const res = await hit(r.file, m);
    const label = `${who} ${m} ${r.path}`;
    expect(res.status, label).toBe(403);
    expect((await res.json()).error, label).toBe(CODE_OVERRIDE[r.path] ?? (authFor(r, m) === "staff" ? "REVIEWER_ACCESS_REQUIRED" : "ADMIN_ACCESS_REQUIRED"));
  };
  it("an anonymous caller gets exactly 403 and the guard's code on every method of every admin route", async () => {
    for (const r of adminFiles) for (const m of r.methods.split("|")) await expectDenied("anonymous", r, m);
  });
  it("a staff session without verified MFA is refused like an anonymous caller (admin and reviewer)", async () => {
    for (const role of ["admin", "reviewer"] as const) {
      await signInUnverified(role);
      for (const r of adminFiles) for (const m of r.methods.split("|")) await expectDenied(`${role} without MFA`, r, m);
    }
  });
  it("a learner gets exactly 403 and the guard's code on every method of every admin route", async () => {
    await signIn("learner");
    for (const r of adminFiles) for (const m of r.methods.split("|")) await expectDenied("learner", r, m);
  });
  it("a reviewer gets exactly 403 ADMIN_ACCESS_REQUIRED on every method of every admin-level route", async () => {
    await signIn("reviewer");
    let checked = 0;
    for (const r of adminFiles) for (const m of r.methods.split("|")) {
      if (authFor(r, m) !== "admin") continue;
      await expectDenied("reviewer", r, m);
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });
  it("the CSV marks the nine staff-level files (content, content/items, corrections, editorial, editorial/export, import, questions, review, visual-queue) as staff and every other admin file as admin", () => {
    expect(adminFiles.filter((r) => r.auth === "staff").map((r) => r.path).sort()).toEqual([
      "/api/admin/content", "/api/admin/content/items", "/api/admin/corrections", "/api/admin/editorial", "/api/admin/editorial/export", "/api/admin/import", "/api/admin/questions", "/api/admin/review", "/api/admin/visual-queue",
    ]);
    expect(adminFiles.filter((r) => r.auth !== "staff").every((r) => r.auth === "admin")).toBe(true);
  });

  // Positive cases. A GET with a verified MFA session answers 200, except /api/admin/content, which needs ?id and answers 400 ID_REQUIRED
  // once the guard has let the caller in. For writes the allowed role must pass the guard: not 401 or 403, and no server error.
  const GET_ALLOWED_STATUS: Record<string, number> = { "/api/admin/content": 400 };
  const passesGuard = async (who: string, r: Row, m: string) => {
    const res = await hit(r.file, m);
    const label = `${who} ${m} ${r.path}`;
    if (m === "GET") expect(res.status, label).toBe(GET_ALLOWED_STATUS[r.path] ?? 200);
    else { expect([401, 403], label).not.toContain(res.status); expect(res.status, label).toBeLessThan(500); }
  };
  it("an admin with verified MFA passes every admin route: GET answers 200, writes pass the guard", async () => {
    await signIn("admin");
    for (const r of adminFiles) if (r.methods.split("|").includes("GET")) await passesGuard("admin", r, "GET");
    for (const r of adminFiles) for (const m of r.methods.split("|")) if (m !== "GET") await passesGuard("admin", r, m);
  });
  it("a reviewer passes the staff-level routes: GET answers 200, writes pass the guard", async () => {
    await signIn("reviewer");
    // A staff route may have no GET at all (editorial/export is POST only); only real GET handlers are hit here.
    for (const r of adminFiles) if (authFor(r, "GET") === "staff" && r.methods.split("|").includes("GET")) await passesGuard("reviewer", r, "GET");
    for (const r of adminFiles) for (const m of r.methods.split("|")) if (m !== "GET" && authFor(r, m) === "staff") await passesGuard("reviewer", r, m);
  });
  it.each(["researcher", "fact_checker", "language_editor", "scholar", "publisher"] as const)("the %s role passes the staff-level GET routes", async (role) => {
    await signIn(role);
    for (const r of adminFiles) if (authFor(r, "GET") === "staff" && r.methods.split("|").includes("GET")) await passesGuard(role, r, "GET");
  });
  it("only admin-level routes stay closed to those editorial roles", async () => {
    await signIn("publisher");
    for (const r of adminFiles) if (authFor(r, "GET") === "admin" && r.methods.split("|").includes("GET")) await expectDenied("publisher", r, "GET");
  });
  it("question bank approve is admin only: a reviewer gets 403 APPROVE_PERMISSION_REQUIRED, an admin passes the guard", async () => {
    const body = { id: "nope", action: "approve", digest: "0".repeat(64) };
    const put = (b: object) => (questions.PUT as unknown as (req: NextRequest) => Promise<Response>)(call("PUT", "/api/admin/questions", b));
    await signIn("reviewer");
    const denied = await put(body);
    expect(denied.status).toBe(403);
    expect((await denied.json()).error).toBe("APPROVE_PERMISSION_REQUIRED");
    await signIn("admin");
    const ok = await put(body);
    expect(ok.status).toBe(404); // past the guard: the question does not exist
    expect((await ok.json()).error).toBe("NOT_FOUND");
  });
  it("lib/rbac.ts has no super_admin: the roles are learner, six editorial roles and admin", () => {
    expect([...ROLES].sort()).toEqual(["admin", "fact_checker", "language_editor", "learner", "publisher", "researcher", "reviewer", "scholar"]);
    expect(Object.keys(ROLE_BUNDLES)).not.toContain("super_admin");
    expect(Object.keys(CATALOGUE).some((k) => k.includes("super_admin"))).toBe(false);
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
