import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/ai/tools/route";
import { TOOLS, publicTool, rbacKey } from "@/lib/admin-ai/registry";
import { dailyCap, run, toolsFor, type RunResult } from "@/lib/admin-ai/run";
import { CATALOGUE } from "@/lib/rbac";
import { EVIL, call, count, db, seedUser, setEnv, signIn } from "./helpers";

const contract = JSON.parse(readFileSync(new URL("../docs/ADMIN_AI_CONTRACT.json", import.meta.url), "utf8"));
const toolDef = contract.$defs.tool;

const enable = () => db().prepare("INSERT INTO settings(key,value) VALUES('admin.ai_enabled','true') ON CONFLICT(key) DO UPDATE SET value='true'").run();
const aiRows = () => db().prepare("SELECT * FROM audit_events WHERE action='AI_TOOL_CALL' ORDER BY seq").all<Record<string, string>>().then((r) => r.results);
const post = (body: unknown, o = {}) => POST(call("POST", "/api/admin/ai/tools", body, o));
/** Narrows a refused run to the contract error shape (not the failed tool-call shape). */
const asErr = (r: RunResult) => {
  expect(r.ok).toBe(false);
  if (r.ok || !("error" in r.body)) throw new Error("expected an error body");
  return { status: r.status, ...r.body };
};
const asAdmin = async () => { const u = await signIn("admin"); return { userId: u.id, role: "admin" }; };

beforeEach(() => {
  setEnv("ADMIN_AI_ENABLED", undefined);
  setEnv("ADMIN_AI_DAILY_CALL_CAP", undefined);
});

describe("registry entries match the contract", () => {
  it("has every required key, no extra key, and the values the contract requires for its kind", () => {
    expect(TOOLS.map((t) => t.name)).toEqual(["list_admin_requests", "editorial_queue_summary", "list_audit_events", "draft_editorial_note", "assign_admin_request"]);
    // the contract's own starter name for the audit tool is used (it was recent_audit_events before ADM-AI-02)
    expect(contract.readToolsPhase1.tools.map((t: { name: string }) => t.name)).toContain("list_audit_events");
    for (const t of TOOLS) {
      const e = publicTool(t) as unknown as Record<string, unknown>;
      for (const k of toolDef.required) expect(e, `${t.name}.${k}`).toHaveProperty(k);
      expect(Object.keys(e).every((k) => k in toolDef.properties)).toBe(true);
      expect(e.name).toMatch(new RegExp(contract.$defs.toolName.pattern));
      expect((e.description as string).length).toBeGreaterThan(0);
      expect((e.description as string).length).toBeLessThanOrEqual(300);
      // contract allOf: read = no confirm, no step-up, ADM-AI-01; write = confirm, ADM-AI-02 (write needs no step-up in riskLevels)
      if (e.kind === "read") { expect(e.needs_confirm).toBe(false); expect(e.needs_step_up).toBe(false); expect(e.phase).toBe("ADM-AI-01"); }
      else { expect(e.kind).toBe("write"); expect(e.needs_confirm).toBe(true); expect(e.needs_step_up).toBe(contract.riskLevels.write.stepUp); expect(e.phase).toBe("ADM-AI-02"); }
      expect(e.required_permission).toMatch(/^[a-z_]+:[a-z_]+$/);
      expect(e.max_rows as number).toBeGreaterThanOrEqual(1);
      expect(e.max_rows as number).toBeLessThanOrEqual(50);
      expect((e.input_schema as { additionalProperties: unknown }).additionalProperties).toBe(false);
      expect((e.output_schema as { type: unknown }).type).toBe("object");
      expect(Object.keys(CATALOGUE)).toContain(rbacKey(e.required_permission as string));
      for (const k of ["handler", "validator", "preview", "effects"]) expect(e).not.toHaveProperty(k);
    }
  });
  it("offers exactly two write tools and no money or destructive tool, and no tool that publishes", () => {
    expect(TOOLS.filter((t) => t.kind === "write").map((t) => t.name)).toEqual(["draft_editorial_note", "assign_admin_request"]);
    expect(TOOLS.some((t) => t.kind === "money" || t.kind === "destructive")).toBe(false);
    expect(TOOLS.some((t) => /publish|release/i.test(t.name))).toBe(false);
    for (const t of TOOLS) {
      if (t.kind === "write") { expect(t.preview).toBeTypeOf("function"); expect(t.effects).toBeTypeOf("function"); expect(t.handler).toBeUndefined(); }
      else { expect(t.handler).toBeTypeOf("function"); expect(t.preview).toBeUndefined(); expect(t.effects).toBeUndefined(); }
    }
  });
});

describe("kill switch", () => {
  it("is off by default: refuses with 503 and writes a denied audit row", async () => {
    const who = await asAdmin();
    const r = await run("list_audit_events", {}, who);
    const e = asErr(r);
    expect(e.status).toBe(503); expect(e.error).toBe("ai_disabled"); expect(e.message).toMatch(/[\u0600-\u06FF]/);
    const rows = await aiRows();
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ result: "denied", source: "ai", actor_id: who.userId });
  });
  it("the ADMIN_AI_ENABLED env value turns it off even when the setting is on, and an unreadable value is off", async () => {
    const who = await asAdmin();
    await enable();
    expect((await run("list_audit_events", {}, who)).ok).toBe(true);
    for (const v of ["0", "false", "maybe", ""]) {
      setEnv("ADMIN_AI_ENABLED", v);
      expect((await run("list_audit_events", {}, who)).ok, v).toBe(false);
    }
    setEnv("ADMIN_AI_ENABLED", "true");
    expect((await run("list_audit_events", {}, who)).ok).toBe(true);
  });
  it("the route answers 503 while it is off", async () => {
    await signIn("admin");
    const res = await post({ tool: "list_audit_events" });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("ai_disabled");
  });
});

describe("permissions and the tool list", () => {
  it("refuses each role without the permission, and lists only the tools the role may use", async () => {
    await enable();
    const reviewer = { userId: (await seedUser("reviewer")).id, role: "reviewer" };
    const learner = { userId: (await seedUser("learner")).id, role: "learner" };
    for (const name of ["list_audit_events", "list_admin_requests"]) {
      const r = await run(name, {}, reviewer);
      const e = asErr(r);
      expect(e.status, name).toBe(403); expect(e.error).toBe("forbidden");
    }
    expect((await run("editorial_queue_summary", {}, reviewer)).ok).toBe(true);
    for (const t of TOOLS) expect((await run(t.name, {}, learner)).ok, t.name).toBe(false);
    expect(toolsFor("reviewer").map((t) => t.name)).toEqual(["editorial_queue_summary", "draft_editorial_note"]); // read + content.edit; no users or audit tools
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
    expect(j.tools.length).toBe(5);
    expect(JSON.stringify(j)).not.toContain(u.id);
    const r = await signIn("reviewer");
    const no = await GET(call("GET", "/api/admin/ai/tools"));
    expect(no.status).toBe(403);
    const denied = (await db().prepare("SELECT * FROM audit_events WHERE action='ADMIN_DENIED'").all<Record<string, string>>()).results;
    expect(denied[0]).toMatchObject({ actor_id: r.id, target_id: "GET /api/admin/ai/tools" });
  });
  it("is 403 for no session and for a learner", async () => {
    expect((await GET(call("GET", "/api/admin/ai/tools"))).status).toBe(403);
    expect((await post({ tool: "list_audit_events" })).status).toBe(403);
    await signIn("learner");
    expect((await post({ tool: "list_audit_events" })).status).toBe(403);
  });
  it("POST refuses a cross-origin request", async () => {
    await signIn("admin");
    await enable();
    const res = await post({ tool: "list_audit_events" }, EVIL);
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
      const e = asErr(r);
      expect(e.status).toBe(400); expect(e.error).toBe("unknown_tool");
    }
  });
  it("refuses bad input with invalid_args", async () => {
    const who = await asAdmin();
    await enable();
    for (const [tool, input] of [
      ["list_audit_events", { limit: 0 }], ["list_audit_events", { limit: 51 }], ["list_audit_events", { limit: "5" }],
      ["list_audit_events", { limit: 1.5 }], ["list_audit_events", { extra: 1 }], ["list_audit_events", "x"],
      ["list_admin_requests", { limit: -1 }], ["editorial_queue_summary", { status: "DRAFT" }],
    ] as const) {
      const r = await run(tool, input, who);
      expect(r.ok, JSON.stringify([tool, input])).toBe(false);
      expect(asErr(r).error).toBe("invalid_args");
    }
  });
  it("accepts the limit bounds and caps the rows", async () => {
    const who = await asAdmin();
    await enable();
    for (let i = 0; i < 3; i++) await run("list_audit_events", {}, who);
    const r = await run("list_audit_events", { limit: 2 }, who);
    expect(r.ok && r.status === 200 && (r.body.tool_call.result.events as unknown[]).length).toBe(2);
    expect((await run("list_audit_events", { limit: 50 }, who)).ok).toBe(true);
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
    expect((await run("list_audit_events", {}, who)).ok).toBe(true);
    expect((await run("list_audit_events", {}, who)).ok).toBe(true);
    const r = await run("list_audit_events", {}, who);
    const e = asErr(r);
    expect(e.status).toBe(429);
    expect(e.error).toBe("rate_limited");
    expect(Date.parse(e.reset_at!)).toBeGreaterThan(Date.now());
    const other = { userId: (await seedUser("admin")).id, role: "admin" };
    expect((await run("list_audit_events", {}, other)).ok).toBe(true);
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
    await run("list_audit_events", {}, who); // off: refused
    await enable();
    const ok = await run("editorial_queue_summary", {}, who);
    await run("nope", {}, who);
    await run("list_audit_events", {}, reviewer); // forbidden
    await run("list_audit_events", { limit: 0 }, who);
    const rows = await aiRows();
    expect(rows.map((r) => [r.target_id, r.result])).toEqual([
      ["list_audit_events", "denied"], ["editorial_queue_summary", "success"], ["unknown_tool", "denied"], ["list_audit_events", "denied"], ["list_audit_events", "denied"],
    ]);
    for (const r of rows) {
      expect(r.source).toBe("ai");
      expect(JSON.parse(r.detail_json).ai_run_id).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(ok.ok && JSON.parse(rows[1].detail_json).ai_run_id).toBe(ok.ok && ok.body.ai_run_id);
    expect(rows.map((r) => JSON.parse(r.detail_json).error)).toEqual(["ai_disabled", undefined, "unknown_tool", "forbidden", "invalid_args"]);
  });
});

describe("unknown tool audit target", () => {
  it("stores the fixed name unknown_tool as target and the typed name (cut to 64) in the detail", async () => {
    const who = await asAdmin();
    await enable();
    const typed = "x".repeat(100);
    await run(typed, {}, who);
    await run(42, {}, who);
    const rows = await aiRows();
    expect(rows.map((r) => r.target_id)).toEqual(["unknown_tool", "unknown_tool"]);
    expect(JSON.parse(rows[0].detail_json)).toMatchObject({ error: "unknown_tool", typed: "x".repeat(64) });
    expect(JSON.parse(rows[1].detail_json).typed).toBe("[number]");
  });
});

describe("failures answer 500 with a failed tool call", () => {
  it("a throwing handler: 500, status failed, no result, one audit row, error text only in the log", async () => {
    const who = await asAdmin();
    await enable();
    await db().prepare("DROP TABLE content_items").run();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await run("editorial_queue_summary", {}, who);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.status).toBe(500);
        const b = r.body as { tool_call: { status: string; result: unknown; tool: string }; message: string };
        expect(b.tool_call).toMatchObject({ status: "failed", result: null, tool: "editorial_queue_summary" });
        expect(b.message).toMatch(/[\u0600-\u06FF]/);
        expect(JSON.stringify(r.body)).not.toMatch(/content_items|no such table/i);
        expect(JSON.stringify(r.body)).not.toContain("ai_disabled");
      }
      expect(log).toHaveBeenCalled();
    } finally { log.mockRestore(); }
    const rows = await aiRows();
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ result: "failed", target_id: "editorial_queue_summary", source: "ai" });
    expect((await post({ tool: "editorial_queue_summary" })).status).toBe(500);
  });
  it("a failing audit write: 500 and no result is returned", async () => {
    const who = await asAdmin();
    await enable();
    await db().prepare("CREATE TRIGGER test_ai_audit_down BEFORE INSERT ON audit_events WHEN NEW.action='AI_TOOL_CALL' AND NEW.result='success' BEGIN SELECT RAISE(ABORT, 'AUDIT_DOWN'); END").run();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await run("editorial_queue_summary", {}, who);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.status).toBe(500);
        expect((r.body as { tool_call: { status: string; result: unknown } }).tool_call).toMatchObject({ status: "failed", result: null });
        expect(JSON.stringify(r.body)).not.toContain("by_status");
      }
    } finally { log.mockRestore(); }
    expect((await aiRows()).some((x) => x.result === "success")).toBe(false);
  });
});

describe("parallel calls at the cap (the count and the insert are one statement)", () => {
  it("5 calls at once with a cap of 2: exactly 2 run and 3 get 429 with a reset time, and only 2 usage rows exist", async () => {
    const who = await asAdmin();
    await enable();
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "2");
    // 5 calls is the most the audit writer can serve at once (lib/audit.ts MAX_TRIES), so the audit rows are not what limits this test.
    const rs = await Promise.all(Array.from({ length: 5 }, () => run("editorial_queue_summary", {}, who)));
    expect(rs.filter((r) => r.ok).length).toBe(2);
    const refused = rs.filter((r) => !r.ok).map(asErr);
    expect(refused.map((e) => e.status)).toEqual([429, 429, 429]);
    for (const e of refused) expect(Date.parse(e.reset_at!)).toBeGreaterThan(Date.now());
    expect(await count("SELECT COUNT(*) AS n FROM admin_ai_usage WHERE admin_id=?", who.userId)).toBe(2);
  });
  it("the cap is shared by reads and proposals, and a failed tool gives its slot back", async () => {
    const who = await asAdmin();
    await enable();
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "1");
    await db().prepare("DROP TABLE content_items").run();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try { expect((await run("editorial_queue_summary", {}, who)).status).toBe(500); } finally { log.mockRestore(); }
    expect(await count("SELECT COUNT(*) AS n FROM admin_ai_usage WHERE admin_id=?", who.userId)).toBe(0); // the failed call kept no slot
    expect((await run("list_audit_events", {}, who)).ok).toBe(true);
    expect(asErr(await run("list_admin_requests", {}, who)).status).toBe(429);
  });
  it("the contract's 10-minute limit of 30 holds even with a bigger daily cap, and the reset time is when the oldest call leaves the window", async () => {
    const who = await asAdmin();
    await enable();
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "200");
    const t0 = Date.now();
    const rows = Array.from({ length: 30 }, (_, i) => db().prepare("INSERT INTO admin_ai_usage(id,admin_id,day,tool,created_at) VALUES(?,?,?,?,?)")
      .bind("u" + i, who.userId, new Date(t0).toISOString().slice(0, 10), "list_audit_events", t0 - 60_000 + i));
    await db().batch(rows);
    const e = asErr(await run("list_audit_events", {}, who, t0));
    expect(e.status).toBe(429);
    expect(e.reset_at).toBe(new Date(t0 - 60_000 + 10 * 60 * 1000).toISOString());
    expect((await run("list_audit_events", {}, who, t0 + 11 * 60 * 1000)).ok).toBe(true); // 11 minutes later the window has moved on
  });
  it("the daily cap cannot be set above the contract's 200", () => {
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "5000");
    expect(dailyCap()).toBe(200);
    setEnv("ADMIN_AI_DAILY_CALL_CAP", "0");
    expect(dailyCap()).toBe(50);
  });
});

describe("route errors carry a request_id", () => {
  it("403, BAD_ORIGIN and INVALID_INPUT answers", async () => {
    const id = /^[0-9a-f-]{36}$/;
    const denied = await GET(call("GET", "/api/admin/ai/tools"));
    expect((await denied.json()).request_id).toMatch(id);
    await signIn("admin");
    await enable();
    const origin = await post({ tool: "list_audit_events" }, EVIL);
    expect(await origin.json()).toMatchObject({ error: "BAD_ORIGIN", request_id: expect.stringMatching(id) });
    const bad = await post({ nottool: 1 });
    expect(await bad.json()).toMatchObject({ error: "INVALID_INPUT", request_id: expect.stringMatching(id) });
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
    for (const t of TOOLS.filter((x) => x.kind === "read")) {
      const r = await run(t.name, {}, { userId: admin.id, role: "admin" });
      expect(r.ok, t.name).toBe(true);
      out[t.name] = r.ok ? r.body.tool_call : null;
    }
    const text = JSON.stringify(out);
    for (const secret of ["private.person", "private reason", "PRIVATE", "B2", "User admin", "password", "hash"]) expect(text, secret).not.toContain(secret);
    const reqs = (out.list_admin_requests as { result: { requests: Record<string, string>[] } }).result.requests;
    expect(reqs.length).toBe(1);
    expect(Object.keys(reqs[0]).sort()).toEqual(["assigned_to", "created_at", "expires_at", "id", "requested_by", "target_id"]);
    expect((out.editorial_queue_summary as { result: unknown }).result).toEqual({ total: 2, by_status: [{ status: "DRAFT", count: 2 }] });
    const events = (out.list_audit_events as { result: { events: Record<string, unknown>[] } }).result.events;
    for (const e of events) expect(Object.keys(e).sort()).toEqual(["action", "actor_id", "at", "result", "seq"]);
    for (const t of Object.values(out) as { source: string }[]) expect(t.source).toMatch(/[\u0600-\u06FF]/);
  });
});
