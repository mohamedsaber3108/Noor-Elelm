import { beforeEach, describe, expect, it } from "vitest";
import { GET as enginesGet } from "@/app/api/admin/engines/route";
import { bus } from "@/lib/engines/bus";
import { initEngines, resetInit } from "@/lib/engines/init";
import { all, register, resetRegistry, setEnabled, status } from "@/lib/engines/registry";
import type { Engine } from "@/lib/engines/types";
import { call, signIn } from "./helpers";

const make = (name: string, setup: Engine["setup"] = () => {}): Engine => ({
  name, description: `${name} engine`, version: "1.0.0", enabled: true, setup, health: { last_ok_at: null, last_error: null },
});

beforeEach(() => { resetRegistry(); resetInit(); });

describe("engine registry", () => {
  it("registers an engine and reports its status", () => {
    register(make("a"));
    expect(status()).toEqual([{ name: "a", description: "a engine", version: "1.0.0", enabled: true, health: { last_ok_at: null, last_error: null } }]);
  });
  it("refuses a duplicate name", () => {
    register(make("a"));
    expect(() => register(make("a"))).toThrow(/DUPLICATE_ENGINE/);
    expect(all()).toHaveLength(1);
  });
  it("lets a failing handler fail alone: the next one runs and last_error is set", () => {
    const seen: unknown[] = [];
    register(make("bad", (b) => b.subscribe("user.suspended", () => { throw new Error("boom"); })));
    register(make("good", (b) => b.subscribe("user.suspended", (p) => seen.push(p))));
    bus.emit("user.suspended", { id: 1 });
    expect(seen).toEqual([{ id: 1 }]);
    const s = Object.fromEntries(status().map((e) => [e.name, e.health]));
    expect(s.bad.last_error).toBe("boom");
    expect(s.good.last_error).toBeNull();
    expect(s.good.last_ok_at).not.toBeNull();
  });
  it("runs handlers in order and stops them after unsubscribe", () => {
    const order: string[] = [];
    const off = bus.subscribe("user.role_changed", () => order.push("1"));
    bus.subscribe("user.role_changed", () => order.push("2"));
    bus.emit("user.role_changed");
    off();
    bus.emit("user.role_changed");
    expect(order).toEqual(["1", "2", "2"]);
  });
  it("does not run the handlers of a disabled engine", () => {
    let n = 0;
    register(make("a", (b) => b.subscribe("correction.submitted", () => n++)));
    setEnabled("a", false);
    bus.emit("correction.submitted");
    expect(n).toBe(0);
    setEnabled("a", true);
    bus.emit("correction.submitted");
    expect(n).toBe(1);
  });
});

describe("initEngines", () => {
  it("registers content and permissions once, however often it is called", () => {
    initEngines();
    initEngines();
    expect(all().map((e) => e.name)).toEqual(["content", "permissions"]);
  });
  it("marks the content engine healthy when a content event arrives", () => {
    initEngines();
    bus.emit("content.revision_saved", {});
    expect(status().find((e) => e.name === "content")!.health.last_ok_at).not.toBeNull();
  });
});

describe("GET /api/admin/engines", () => {
  const get = () => enginesGet(call("GET", "/api/admin/engines"));
  it("is 403 for a learner", async () => {
    await signIn("learner");
    expect((await get()).status).toBe(403);
  });
  it("is 403 for a reviewer, who has no audit.read", async () => {
    await signIn("reviewer");
    expect((await get()).status).toBe(403);
  });
  it("is 200 with no-store for an admin with MFA", async () => {
    await signIn("admin");
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await res.json()).engines.map((e: { name: string }) => e.name)).toEqual(["content", "permissions"]);
  });
});
