import { afterEach, describe, expect, it, vi } from "vitest";
import { PUT as usersPut, DELETE as usersDelete, GET as usersGet } from "@/app/api/admin/users/route";
import { POST as exportPost } from "@/app/api/admin/users/export/route";
import { POST as requestsPost } from "@/app/api/admin/admin-requests/route";
import { verifyAuditChain } from "@/lib/audit";
import { currentRequestId, requestIdFrom, runWithRequestId, SAFE_REQUEST_ID, withRequestIdInError } from "@/lib/request-id";
import { PASSWORD, STEP_UP, call, count, db, seedUser, signIn } from "./helpers";
import { env } from "cloudflare:workers";

// NOOR-U3-06 (U3-27, U3-04): one request id per request, in the header, in error bodies and in audit rows; step-up needs a reason.
// The handler stand-in answers as the test says (mode) and reports the id it saw, so a pass proves the id reaches the handler.
const h = vi.hoisted(() => ({ mode: "ok" as "ok" | "error" | "error-with-id" | "json-ok" | "text-error" }));
vi.mock("vinext/server/fetch-handler", () => ({
  default: {
    fetch: async () => {
      const { currentRequestId: seen } = await import("../lib/request-id");
      const headers = { "Content-Type": "application/json", "x-seen-id": seen() ?? "none" };
      if (h.mode === "error") return new Response(JSON.stringify({ error: "NOPE" }), { status: 403, headers });
      if (h.mode === "error-with-id") return new Response(JSON.stringify({ error: "NOPE", request_id: "from-route" }), { status: 403, headers });
      if (h.mode === "json-ok") return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
      if (h.mode === "text-error") return new Response("plain text", { status: 500, headers: { "Content-Type": "text/plain" } });
      return new Response("ok", { headers: { "x-seen-id": seen() ?? "none" } });
    },
  },
}));
vi.mock("../lib/connector-context", () => ({ runWithConnectorBinding: (_b: unknown, fn: () => unknown) => fn() }));
afterEach(() => { vi.unstubAllEnvs(); h.mode = "ok"; });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function viaWorker(headers: Record<string, string> = {}, path = "/api/admin/users") {
  vi.stubEnv("DEV", false);
  const { default: worker } = await import("../worker/index");
  return (worker as unknown as { fetch: (r: Request, e: unknown, c: unknown) => Promise<Response> })
    .fetch(new Request("https://site.test" + path, { headers }), {}, { props: {} });
}

describe("request id: choosing it", () => {
  it("keeps a safe value from the proxy", () => {
    for (const v of ["abc-123", "A".repeat(64), "7f9c2ba4-e88f-4a0a-8f9e-6a5b9d3a1c11"]) expect(requestIdFrom(v)).toBe(v);
  });
  it("replaces an unsafe, empty, long or missing value with a UUID", () => {
    for (const v of ["has space", "a".repeat(65), "x;y", "<script>", "عربي", "a/b", "id\r\nX-Evil: 1", "", null, undefined]) {
      const id = requestIdFrom(v as string | null | undefined);
      expect(id, String(v)).toMatch(UUID);
      expect(id).not.toBe(v);
      expect(SAFE_REQUEST_ID.test(id)).toBe(true);
    }
  });
  it("is private to each request: two requests running at once never see each other's id", async () => {
    const seen = await Promise.all(["req-a", "req-b", "req-c"].map((id) => runWithRequestId(id, async () => {
      await new Promise((r) => setTimeout(r, Math.random() * 5));
      return currentRequestId();
    })));
    expect(seen).toEqual(["req-a", "req-b", "req-c"]);
    expect(currentRequestId()).toBeUndefined();
  });
});

describe("request id: through the worker", () => {
  it("echoes a valid X-Request-Id on the response and shows it to the handler", async () => {
    const res = await viaWorker({ "x-request-id": "proxy-id-42" });
    expect(res.headers.get("x-request-id")).toBe("proxy-id-42");
    expect(res.headers.get("x-seen-id")).toBe("proxy-id-42");
  });
  it("makes a new UUID when the header is missing or unsafe, and still sets it", async () => {
    for (const headers of [{}, { "x-request-id": "bad value!" }, { "x-request-id": "a".repeat(80) }] as Record<string, string>[]) {
      const res = await viaWorker(headers);
      const id = res.headers.get("x-request-id")!;
      expect(id).toMatch(UUID);
      expect(res.headers.get("x-seen-id")).toBe(id);
    }
  });
  it("gives each request its own id", async () => {
    const a = (await viaWorker()).headers.get("x-request-id");
    const b = (await viaWorker()).headers.get("x-request-id");
    expect(a).not.toBe(b);
  });
  it("adds request_id (the same id as the header) to a JSON error body that lacks it", async () => {
    h.mode = "error";
    const res = await viaWorker({ "x-request-id": "err-id-1" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "NOPE", request_id: "err-id-1" });
    expect(res.headers.get("x-request-id")).toBe("err-id-1");
  });
  it("keeps a request_id the route already put in the body, and leaves successes and non-JSON errors alone", async () => {
    h.mode = "error-with-id";
    expect((await (await viaWorker({ "x-request-id": "err-id-2" })).json()).request_id).toBe("from-route");
    h.mode = "json-ok";
    expect(await (await viaWorker()).json()).toEqual({ ok: true });
    h.mode = "text-error";
    const t = await viaWorker();
    expect([t.status, await t.text()]).toEqual([500, "plain text"]);
    expect(t.headers.get("x-request-id")).toMatch(UUID);
  });
  it("the helper leaves a response with no JSON object error alone", async () => {
    const arr = new Response("[1]", { status: 400, headers: { "Content-Type": "application/json" } });
    expect(await (await withRequestIdInError(arr, "x")).text()).toBe("[1]");
    const noErr = new Response('{"a":1}', { status: 400, headers: { "Content-Type": "application/json" } });
    expect(await (await withRequestIdInError(noErr, "x")).text()).toBe('{"a":1}');
  });
  it("a request body over 1 MB is refused with 413 that carries the request id", async () => {
    vi.stubEnv("DEV", false);
    const { default: worker } = await import("../worker/index");
    const res = await (worker as unknown as { fetch: (r: Request, e: unknown, c: unknown) => Promise<Response> })
      .fetch(new Request("https://site.test/api/x", { method: "POST", headers: { "x-request-id": "big-1" }, body: "x".repeat(1024 * 1024 + 1) }), {}, { props: {} });
    expect(res.status).toBe(413);
    expect(res.headers.get("x-request-id")).toBe("big-1");
    expect(await res.json()).toEqual({ error: "PAYLOAD_TOO_LARGE", request_id: "big-1" });
  });
});

describe("request id: in admin error bodies and audit rows", () => {
  const put = (body: unknown) => usersPut(call("PUT", "/api/admin/users", body));
  const rowOf = async (action: string) => JSON.parse((await db().prepare("SELECT detail_json FROM audit_events WHERE action=? ORDER BY seq DESC LIMIT 1").bind(action).first<{ detail_json: string }>())!.detail_json);

  it("an admin route error carries request_id", async () => {
    await signIn("admin");
    const res = await runWithRequestId("rid-err-1", () => put({ id: "nope", role: "learner", ...STEP_UP }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "NOT_FOUND", request_id: "rid-err-1" });
  });
  it("a refusal (403) carries request_id and its ADMIN_DENIED audit row records it", async () => {
    await signIn("learner");
    const res = await runWithRequestId("rid-deny-1", () => usersGet(call("GET", "/api/admin/users") as never));
    expect(res.status).toBe(403);
    expect((await res.json()).request_id).toBe("rid-deny-1");
    expect(await rowOf("ADMIN_DENIED")).toEqual({ request_id: "rid-deny-1" });
  });
  it("every audit row written in a request records that request's id, and the hash chain still verifies", async () => {
    await signIn("admin");
    const t = await seedUser("learner");
    expect((await runWithRequestId("rid-ok-1", () => put({ id: t.id, role: "reviewer", ...STEP_UP }))).status).toBe(200);
    expect(await rowOf("ROLE_CHANGED")).toEqual({ from: "learner", to: "reviewer", request_id: "rid-ok-1" });
    expect((await runWithRequestId("rid-ok-2", () => usersDelete(call("DELETE", "/api/admin/users", { id: t.id })))).status).toBe(200);
    expect(await rowOf("SESSIONS_REVOKED")).toMatchObject({ request_id: "rid-ok-2" });
    expect(await verifyAuditChain(env.DB as unknown as D1Database)).toMatchObject({ ok: true, brokenAt: null });
  });
  it("outside a request there is no id, so an audit row and an error body have no made-up request_id", async () => {
    await signIn("admin");
    const t = await seedUser("learner");
    await put({ id: t.id, role: "reviewer", ...STEP_UP });
    expect(await rowOf("ROLE_CHANGED")).toEqual({ from: "learner", to: "reviewer" });
    expect(await (await put({ id: "nope", role: "learner", ...STEP_UP })).json()).toEqual({ error: "NOT_FOUND" });
  });
});

describe("step-up reason", () => {
  const roleBody = (extra: object) => ({ role: "reviewer", password: PASSWORD, ...extra });
  const calls: [string, (reason: unknown, password?: string) => Promise<Response>][] = [
    ["role change", async (reason, password = PASSWORD) => { const t = await seedUser("learner"); return usersPut(call("PUT", "/api/admin/users", { ...roleBody({ reason }), id: t.id, password })); }],
    ["suspend", async (reason, password = PASSWORD) => { const t = await seedUser("learner"); return usersPut(call("PUT", "/api/admin/users", { id: t.id, suspend: true, password, reason })); }],
    ["export", async (reason, password = PASSWORD) => exportPost(call("POST", "/api/admin/users/export", { password, reason }))],
    ["admin request decision", async (reason, password = PASSWORD) => requestsPost(call("POST", "/api/admin/admin-requests", { id: "x", decision: "APPROVE", password, reason }) as never)],
  ];
  it.each(calls)("%s: a missing, short or too long reason is refused with 400 REASON_REQUIRED before any change", async (_name, run) => {
    await signIn("admin");
    for (const reason of [undefined, "", "          ", "قصير", "عشرة أحرف", "x".repeat(301)]) {
      const res = await run(reason);
      expect(res.status, String(reason)).toBe(400);
      expect((await res.json()).error, String(reason)).toBe("REASON_REQUIRED");
    }
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action IN ('ROLE_CHANGED','USER_EXPORT','USER_SUSPENDED','ADMIN_PROMOTION_REJECTED')")).toBe(0);
  });
  it.each(calls)("%s: no password is refused with 400 STEP_UP_REQUIRED, and a wrong one with 403 STEP_UP_FAILED", async (_name, run) => {
    await signIn("admin");
    const none = await run("سبب واضح للتغيير", "");
    expect([none.status, (await none.json()).error]).toEqual([400, "STEP_UP_REQUIRED"]);
    const wrong = await run("سبب واضح للتغيير", "wrong-password-123");
    expect([wrong.status, (await wrong.json()).error]).toEqual([403, "STEP_UP_FAILED"]);
  });
  it("an Arabic reason is accepted and stored in the audit row's reason column, trimmed", async () => {
    const admin = await signIn("admin");
    const t = await seedUser("learner");
    const res = await usersPut(call("PUT", "/api/admin/users", { id: t.id, role: "reviewer", password: PASSWORD, reason: "  ترقية لمراجعة المحتوى بطلب المدير  " }));
    expect(res.status).toBe(200);
    const row = await db().prepare("SELECT reason,actor_id FROM audit_events WHERE action='ROLE_CHANGED'").first<{ reason: string; actor_id: string }>();
    expect(row).toEqual({ reason: "ترقية لمراجعة المحتوى بطلب المدير", actor_id: admin.id });
  });
  it("the export audit row stores the reason, and exactly 10 characters is enough", async () => {
    await signIn("admin");
    expect((await exportPost(call("POST", "/api/admin/users/export", { password: PASSWORD, reason: "1234567890" }))).status).toBe(200);
    expect((await db().prepare("SELECT reason FROM audit_events WHERE action='USER_EXPORT'").first<{ reason: string }>())?.reason).toBe("1234567890");
  });
});

describe("count of affected rows before and after a bulk or destructive action", () => {
  it("export: the response header and the audit row give the same row count", async () => {
    await signIn("admin");
    await seedUser("learner"); await seedUser("learner");
    const res = await exportPost(call("POST", "/api/admin/users/export", { password: PASSWORD, reason: "تصدير للمراجعة السنوية" }));
    expect(res.headers.get("X-Export-Rows")).toBe("3");
    expect((await res.text()).trim().split("\n").length).toBe(4); // header line plus 3 users
    expect(JSON.parse((await db().prepare("SELECT detail_json FROM audit_events WHERE action='USER_EXPORT'").first<{ detail_json: string }>())!.detail_json)).toMatchObject({ rows: 3 });
  });
  it("end sessions: the list shows each user's active sessions, and the response and the audit row give the count that ended", async () => {
    await signIn("admin");
    const t = await seedUser("learner");
    for (const id of ["s1", "s2"]) await db().prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)").bind(id, t.id, Date.now() + 100000).run();
    await db().prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES('old',?,?)").bind(t.id, Date.now() - 1000).run(); // expired: not counted
    const list = await (await usersGet(call("GET", "/api/admin/users") as never)).json();
    expect(list.users.find((u: { id: string }) => u.id === t.id).activeSessions).toBe(2);
    const res = await usersDelete(call("DELETE", "/api/admin/users", { id: t.id }));
    expect(res.status).toBe(200);
    // shown count (activeSessions in the list) = X-Sessions-Ended = audit sessions_ended; the expired row is removed too but counted apart
    expect(res.headers.get("X-Sessions-Ended")).toBe("2");
    const detail = JSON.parse((await db().prepare("SELECT detail_json FROM audit_events WHERE action='SESSIONS_REVOKED'").first<{ detail_json: string }>())!.detail_json);
    expect(detail).toMatchObject({ sessions_ended: 2, expired_removed: 1 });
    expect(Number(res.headers.get("X-Sessions-Ended"))).toBe(list.users.find((u: { id: string }) => u.id === t.id).activeSessions);
    expect(detail.sessions_ended).toBe(Number(res.headers.get("X-Sessions-Ended")));
    expect(await count("SELECT COUNT(*) AS n FROM sessions WHERE user_id=?", t.id)).toBe(0); // all three rows are gone
  });
  it("the pages show the count before the action (source check)", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
    expect(read("components/admin-export.tsx")).toContain("عدد المستخدمين في الملف");
    expect(read("components/admin-users.tsx")).toContain("u.activeSessions");
    expect(read("components/admin-users.tsx")).toContain("await askConfirm({ message: (typeof n === 'number'"); // the Arabic confirm dialog (S02) shows the count
  });
});
