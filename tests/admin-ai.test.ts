import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/admin/ai/tools/route";
import { TOOLS, publicTool, rbacKey } from "@/lib/admin-ai/registry";
import { run, toolsFor } from "@/lib/admin-ai/run";
import { CATALOGUE } from "@/lib/rbac";
import { EVIL, call, db, seedUser, setEnv, signIn } from "./helpers";

const contract = JSON.parse(readFileSync(new URL("../docs/ADMIN_AI_CONTRACT.json", import.meta.url), "utf8"));
const toolDef = contract.$defs.tool;

const enable = () => db().prepare("INSERT INTO settings(key,value) VALUES('admin.ai_enabled','true') ON CONFLICT(key) DO UPDATE SET value='true'").run();
const aiRows = () => db().prepare("SELECT * FROM audit_events WHERE action='AI_TOOL_CALL' ORDER BY seq").all<Record<string, string>>().then((r) => r.results);
const post = (body: unknown, o = {}) => POST(call("POST", "/api/admin/ai/tools", body, o));
const asAdmin = async () => { const u = await signIn("admin"); return { userId: u.id, role: "admin" }; };

beforeEach(() => {
  setEnv("ADMIN_AI_ENABLED", undefined);
  setEnv("ADMIN_AI_DAILY_CALL_CAP", undefined);
});

describe("registry entries match the contract", () => {
  it("has every required key, no extra key, and read-level values", () => {
    expect(TOOLS.map((t) => t.name)).toEqual(["list_admin_requests", "editorial_queue_summary", "recent_audit_events"]);
    for (const t of TOOLS) {
      const e = publicTool(t) as unknown as Record<string, unknown>;
      for (const k of toolDef.required) expect(e, `${t.name}.${k}`).toHaveProperty(k);
      expect(Object.keys(e).every((k) => k in toolDef.properties)).toBe(true);
      expect(e.name).toMatch(new RegExp(contract.$defs.toolName.pattern));
      expect((e.description as string).length).toBeGreaterThan(0);
      expect((e.description as string).length).toBeLessThanOrEqual(300);
      expect(e.kind).toBe("read");
      expect(e.needs_confirm).toBe(false);
      expect(e.needs_step_up).toBe(false);
      expect(e.phase).toBe("ADM-AI-01");
      expect(e.required_permission).toMatch(/^[a-z_]+:[a-z_]+$/);
      expect(e.max_rows as number).toBeGreaterThanOrEqual(1);
      expect(e.max_rows as number).toBeLessThanOrEqual(50);
      expect((e.input_schema as { additionalProperties: unknown }).additionalProperties).toBe(false);
      expect((e.output_schema as { type: unknown }).type).toBe("object");
      expect(Object.keys(CATALOGUE)).toContain(rbacKey(e.required_permission as string));
      expect(e).not.toHaveProperty("handler");
      expect(e).not.toHaveProperty("validator");
    }
  });
  it("offers no write, money or destructive tool", () => {
    expect(TOOLS.every((t) => t.kind === "read")).toBe(true);
  });
});

describe("kill switch", () => {
  it("is off by default: refuses with 503 and writes a denied audit row", async () => {
    const who = await asAdmin();
    const r = await run("recent_audit_events", {}, who);
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.status).toBe(503); expect(r.body.error).toBe("ai_disabled"); expect(r.body.message).toMatch(/[\u0600-\u06FF]/); }
    const rows = await aiRows();
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ result: "denied", source: "ai", actor_id: who.userId });
  });
  it("the ADMIN_AI_ENABLED env value turns it off even when the setting is on, and an unreadable value is off", async () => {
    const who = await asAdmin();
    await enable();
    expect((await run("recent_audit_events", {}, who)).ok).toBe(true);
    for (const v of ["0", "false", "maybe", ""]) {
      setEnv("ADMIN_AI_ENABLED", v);
      expect((await run("recent_audit_events", {}, who)).ok, v).toBe(false);
    }
    setEnv("ADMIN_AI_ENABLED", "true");
    expect((await run("recent_audit_events", {}, who)).ok).toBe(true);
  });
  it("the route answers 503 while it is off", async () => {
    await signIn("admin");
    const res = await post({ tool: "recent_audit_events" });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("ai_disabled");
  });
});

describe("permissions and the tool list", () => {
  it("refuses each role without the permission, and lists only the tools the role may use", async () => {
    await enable();
    const reviewer = { userId: (await seedUser("reviewer")).id, role: "reviewer" };
    const learner = { userId: (await seedUser("learner")).id, role: "learner" };
    for (const name of ["recent_audit_events", "list_admin_requests"]) {
      const r = await run(name, {}, reviewer);
      expect(r.ok, name).toBe(false);
      if (!r.ok) { expect(r.status).toBe(403); expect(r.body.error).toBe("forbidden"); }
    }
    expect((await run("editorial_queue_summary", {}, reviewer)).ok).toBe(true);
    for (const t of TOOLS) expect((await run(t.name, {}, learner)).ok, t.name).toBe(false);
    expect(toolsFor("reviewer").map((t) => t.name)).toEqual(["editorial_queue_summary"]);
    expect(toolsFor("learner")).toEqual([]);
    expect(toolsFor("admin").map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
  });
  it("GET /api/admin/ai/tools: admin gets the contract list with no-store, others get 403 and a denied row", async () => {
    const u = await signIn("admin");
    const ok = await GET(call("GET", "/api/admin/ai/tools"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
    const j = await ok.json();
    expect(Object.keys(j).sort()).toEqual(["tools", "version"]);
    expect(j.tools.length).toBe(3);
    expect(JSON.stringify(j)).not.toContain(u.id);
    const r = await signIn("reviewer");
    const no = await GET(call("GET", "/api/admin/ai/tools"));
    expect(no.status).toBe(403);
    const denied = (await db().prepare("SELECT * FROM audit_events WHERE action='ADMIN_DENIED'").all<Record<string, string>>()).results;
    expect(denied[0]).toMatchObject({ actor_id: r.id, target_id: "GET /api/admin/ai/tools" });
  });
  it("is 403 for no session and for a learner", async () => {
    expect((await GET(call("GET", "/api/admin/ai/tools"))).status).toBe(403);
    expect((await post({ tool: "recent_audit_events" })).status).toBe(403);
    await signIn("learner");
    expect((await post({ tool: "recent_audit_events" })).status).toBe(403);
  });
  it("POST refuses a cross-origin request", async () => {
    await signIn("admin");
    await enable();
    const res = await post({ tool: "recent_audit_events" }, EVIL);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("BAD_ORIGIN");
  });
});

describe("unknown tool and input validation", () => {
  it("refuses an unknown tool and a write-looking name", async () => {
    const who = await asAdmin();
    await enable();
    for (const name of ["nope", "set_feature_flag", "", 42, null]) {
      const r = await run(name, {}, who);
      expect(r.ok).toBe(false);
      if (!r.ok) { expect(r.status).toBe(400); expect(r.body.error).toBe("unknown_tool"); }
    }
  });
  it("refuses bad input with invalid_args", async () => {
    const who = await asAdmin();
    await enable();
    for (const [tool, input] of [
      ["recent_audit_events", { limit: 0 }], ["recent_audit_events", { limit: 51 }], ["recent_audit_events", { limit: "5" }],
      ["recent_audit_events", { limit: 1.5 }], ["recent_audit_events", { extra: 1 }], ["recent_audit_events", "x"],
      ["list_admin_requests", { limit: -1 }], ["editorial_queue_summary", { status: "DRAFT" }],
    ] as const) {
      const r = await run(tool, input, who);
      expect(r.ok, JSON.stringify([tool, input])).toBe(false);
      if (!r.ok) expect(r.body.error).toBe("invalid_args");
    }
  });
  it("accepts the limit bounds and caps the rows", async () => {
    const who = await asAdmin();
    await enable();
    for (let i = 0; i < 3; i++) await run("recent_audit_events", {}, who);
    const r = await run("recent_audit_events", { limit: 2 }, who);
    expect(r.ok && (r.body.tool_call.result.events as unknown[]).length).toBe(2);
    expect((await run("recent_audit_events", { limit: 50 }, who)).ok).toBe(true);
  });
  it("the route answers 400 for a malformed body", async () => {
    await signIn("admin");
    await enable();
    expect((await post({ nottool: 1 })).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
  });
});

describe("daily cap", () => {
  it("refuses the call after the cap with 429 and a reset time, and counts per admin", async () => {
    const who = await asAdmin();
    await enable();
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "2");
    expect((await run("recent_audit_events", {}, who)).ok).toBe(true);
    expect((await run("recent_audit_events", {}, who)).ok).toBe(true);
    const r = await run("recent_audit_events", {}, who);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(429);
      expect(r.body.error).toBe("rate_limited");
      expect(Date.parse(r.body.reset_at!)).toBeGreaterThan(Date.now());
    }
    const other = { userId: (await seedUser("admin")).id, role: "admin" };
    expect((await run("recent_audit_events", {}, other)).ok).toBe(true);
  });
  it("the route answers 429", async () => {
    await signIn("admin");
    await enable();
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "1");
    expect((await post({ tool: "editorial_queue_summary" })).status).toBe(200);
    const res = await post({ tool: "editorial_queue_summary" });
    expect(res.status).toBe(429);
    expect((await res.json()).reset_at).toBeTruthy();
  });
  it("a bad cap value falls back to 50", async () => {
    const who = await asAdmin();
    await enable();
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "abc");
    for (let i = 0; i < 3; i++) expect((await run("editorial_queue_summary", {}, who)).ok).toBe(true);
  });
});

describe("audit row for every call", () => {
  it("writes one row per call, allowed or refused, with source ai and the run id", async () => {
    const who = await asAdmin();
    const reviewer = { userId: (await seedUser("reviewer")).id, role: "reviewer" };
    await run("recent_audit_events", {}, who); // off: refused
    await enable();
    const ok = await run("editorial_queue_summary", {}, who);
    await run("nope", {}, who);
    await run("recent_audit_events", {}, reviewer); // forbidden
    await run("recent_audit_events", { limit: 0 }, who);
    const rows = await aiRows();
    expect(rows.map((r) => [r.target_id, r.result])).toEqual([
      ["recent_audit_events", "denied"], ["editorial_queue_summary", "success"], ["nope", "denied"], ["recent_audit_events", "denied"], ["recent_audit_events", "denied"],
    ]);
    for (const r of rows) {
      expect(r.source).toBe("ai");
      expect(JSON.parse(r.detail_json).ai_run_id).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(ok.ok && JSON.parse(rows[1].detail_json).ai_run_id).toBe(ok.ok && ok.body.ai_run_id);
    expect(rows.map((r) => JSON.parse(r.detail_json).error)).toEqual(["ai_disabled", undefined, "unknown_tool", "forbidden", "invalid_args"]);
  });
});

describe("no personal data in outputs", () => {
  it("returns ids, dates, actions and counts only", async () => {
    const admin = await signIn("admin");
    await enable();
    const target = await seedUser("learner", "private.person@example.test");
    const now = Date.now();
    await db().prepare("INSERT INTO admin_requests(id,target_id,requested_by,reason,status,created_at,expires_at) VALUES(?,?,?,?,?,?,?)")
      .bind("req1", target.id, admin.id, "my private reason text", "PENDING", now, now + 3600000).run();
    await db().prepare("INSERT INTO content_items(id,world,slug,title,body,status) VALUES(?,?,?,?,?,?)")
      .bind("c1", "w", "s1", "PRIVATE TITLE", "PRIVATE BODY TEXT", "DRAFT").run();
    await db().prepare("INSERT INTO content_items(id,world,slug,title,body,status) VALUES(?,?,?,?,?,?)")
      .bind("c2", "w", "s2", "T2", "B2", "DRAFT").run();
    const out: Record<string, unknown> = {};
    for (const t of TOOLS) {
      const r = await run(t.name, {}, { userId: admin.id, role: "admin" });
      expect(r.ok, t.name).toBe(true);
      out[t.name] = r.ok ? r.body.tool_call : null;
    }
    const text = JSON.stringify(out);
    for (const secret of ["private.person", "private reason", "PRIVATE", "B2", "User admin", "password", "hash"]) expect(text, secret).not.toContain(secret);
    const reqs = (out.list_admin_requests as { result: { requests: Record<string, string>[] } }).result.requests;
    expect(reqs.length).toBe(1);
    expect(Object.keys(reqs[0]).sort()).toEqual(["created_at", "expires_at", "id", "requested_by", "target_id"]);
    expect((out.editorial_queue_summary as { result: unknown }).result).toEqual({ total: 2, by_status: [{ status: "DRAFT", count: 2 }] });
    const events = (out.recent_audit_events as { result: { events: Record<string, unknown>[] } }).result.events;
    for (const e of events) expect(Object.keys(e).sort()).toEqual(["action", "actor_id", "at", "result", "seq"]);
    for (const t of Object.values(out) as { source: string }[]) expect(t.source).toMatch(/[\u0600-\u06FF]/);
  });
});
