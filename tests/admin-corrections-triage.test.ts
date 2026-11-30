import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POST as triage } from "@/app/api/admin/corrections/route";
import { GET as listReports, POST as report } from "@/app/api/corrections/route";
import { EVIL, call, count, signIn } from "./helpers";

// NOOR-ADM-09 (order 019 O19-11i): reviewers triage correction reports; every decision is an audit row.
const ITEM = "NAI-40f9bf8f7dd9";
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const send = (body: object | null, o = {}) => triage(call("POST", "/api/admin/corrections", body, o));
async function newReport() {
  await signIn("learner");
  const r = await report(call("POST", "/api/corrections", { contentId: ITEM, message: "The date in the second paragraph looks wrong to me." }));
  expect(r.status).toBe(201);
  return (await r.json()).id as string;
}
const list = async () => (await (await listReports()).json()).reports as { id: string; status: string; triage_note: string }[];

describe("POST /api/admin/corrections", () => {
  it("a reviewer resolves, reopens and dismisses a report; the list shows the latest status and note", async () => {
    const id = await newReport();
    await signIn("reviewer");
    expect((await list()).find((r) => r.id === id)?.status).toBe("OPEN");
    const res = await send({ id, status: "RESOLVED", note: "Fixed the date." });
    expect([res.status, await res.json()]).toEqual([200, { id, status: "RESOLVED" }]);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await list()).find((r) => r.id === id)).toMatchObject({ status: "RESOLVED", triage_note: "Fixed the date." });
    await send({ id, status: "OPEN" });
    expect((await list()).find((r) => r.id === id)?.status).toBe("OPEN");
    await signIn("admin");
    await send({ id, status: "DISMISSED", note: "Source agrees with the text." });
    expect((await list()).find((r) => r.id === id)?.status).toBe("DISMISSED");
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=? AND target_id=?", "CORRECTION_TRIAGE", id)).toBe(3);
  });
  it("rejects a bad status, a long note and an unknown report, and writes nothing", async () => {
    const id = await newReport();
    await signIn("reviewer");
    for (const [body, code, error] of [
      [{ id, status: "DELETED" }, 400, "INVALID_TRIAGE"],
      [{ id, status: "RESOLVED", note: "x".repeat(501) }, 400, "INVALID_TRIAGE"],
      [{ id: "no-such-report", status: "RESOLVED" }, 404, "REPORT_NOT_FOUND"],
      [null, 400, "INVALID_JSON"],
    ] as const) {
      const res = await send(body);
      expect([res.status, (await res.json()).error], JSON.stringify(body)).toEqual([code, error]);
    }
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=?", "CORRECTION_TRIAGE")).toBe(0);
  });
  it("anonymous and learner get 403; the learner writes an ADMIN_DENIED row (anonymous never does, lib/audit-denied.ts); cross-origin is refused", async () => {
    const denied = () => count("SELECT COUNT(*) AS n FROM audit_events WHERE action=\x27ADMIN_DENIED\x27");
    let res = await send({ id: "any-report", status: "RESOLVED" }); // no session yet: anonymous
    expect([res.status, (await res.json()).error]).toEqual([403, "REVIEWER_ACCESS_REQUIRED"]);
    expect(await denied()).toBe(0);
    const id = await newReport(); // signs in a learner
    res = await send({ id, status: "RESOLVED" });
    expect([res.status, (await res.json()).error]).toEqual([403, "REVIEWER_ACCESS_REQUIRED"]);
    expect(await denied()).toBe(1);
    await signIn("reviewer");
    res = await send({ id, status: "RESOLVED" }, EVIL);
    expect([res.status, (await res.json()).error]).toEqual([403, "BAD_ORIGIN"]);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=?", "CORRECTION_TRIAGE")).toBe(0);
  });
  it("the inbox shows the status, filters open reports and posts to the triage route", () => {
    const c = read("components/corrections.tsx");
    expect(c).toContain("fetch(\x22/api/admin/corrections\x22,{method:\x22POST\x22");
    expect(c).toContain("الحالة: {TRIAGE_AR[status]}");
    expect(c).toContain("المفتوحة فقط");
    for (const t of ["تم التصحيح", "لا يلزم تصحيح", "إعادة فتح"]) expect(c).toContain(t);
  });
});
