import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GET as contentGet, PUT as contentPut } from "@/app/api/admin/content/route";
import { GET as itemsGet } from "@/app/api/admin/content/items/route";
import { ADMIN_NAV, visibleNav } from "@/lib/admin-shell";
import { isKnownRoute } from "@/lib/routes";
import { call, count, db, signIn } from "./helpers";

// NOOR-ADM-04 (matrix A13): content list, revisions with author and time, AI-assisted declaration. No publish (A17 is an owner decision).
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const seed = (id: string, over: Record<string, string> = {}) =>
  db().prepare("INSERT INTO content_items(id,world,slug,title,body,status) VALUES(?,?,?,?,?,?)")
    .bind(id, over.world ?? "w1", id, over.title ?? "عنوان " + id, over.body ?? "نص طويل لا يظهر في القائمة", over.status ?? "NEEDS_SOURCE").run();
const list = (qs = "") => itemsGet(call("GET", "/api/admin/content/items" + qs));
const open = (id: string) => contentGet(call("GET", "/api/admin/content?id=" + id));
const edit = (body: object) => contentPut(call("PUT", "/api/admin/content", body));
const item = (id: string) => db().prepare("SELECT revision,title,ai_assisted FROM content_items WHERE id=?").bind(id).first<{ revision: number; title: string; ai_assisted: number }>();

describe("content list", () => {
  it("lists items without body text, with filters, paging fields and the values for the filters", async () => {
    await signIn("reviewer");
    await seed("c1", { world: "w1", status: "NEEDS_SOURCE" });
    await seed("c2", { world: "w2", status: "IMPORTED" });
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const j = await res.json();
    expect(j).toMatchObject({ total: 2, page: 1, pageSize: 25, statuses: ["IMPORTED", "NEEDS_SOURCE"], worlds: ["w1", "w2"] });
    expect(JSON.stringify(j)).not.toContain("نص طويل");
    expect(Object.keys(j.items[0]).sort()).toEqual(["aiAssisted", "id", "revision", "status", "title", "updatedAt", "world"]);
    expect((await (await list("?status=IMPORTED")).json()).items.map((i: { id: string }) => i.id)).toEqual(["c2"]);
    expect((await (await list("?world=w1")).json()).total).toBe(1);
    expect((await list("?status=bad value")).status).toBe(400);
    expect((await list("?page=0")).status).toBe(400);
  });
  it("is refused with 403 REVIEWER_ACCESS_REQUIRED for anonymous and learner, and writes an ADMIN_DENIED row for the learner", async () => {
    let res = await list();
    expect([res.status, (await res.json()).error]).toEqual([403, "REVIEWER_ACCESS_REQUIRED"]);
    const u = await signIn("learner");
    res = await list();
    expect([res.status, (await res.json()).error]).toEqual([403, "REVIEWER_ACCESS_REQUIRED"]);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action='ADMIN_DENIED' AND actor_id=?", u.id)).toBe(1);
  });
});

describe("edit, revisions and the AI-assisted declaration", () => {
  it("an edit makes a revision of the old text, bumps the version, and the list shows versions newest first with the editor's name", async () => {
    const u = await signIn("reviewer");
    await seed("c1", { title: "الأصل" });
    expect((await edit({ id: "c1", revision: 1, title: "نسخة ٢", body: "نص ٢" })).status).toBe(200);
    expect((await edit({ id: "c1", revision: 2, title: "نسخة ٣", body: "نص ٣" })).status).toBe(200);
    expect(await item("c1")).toMatchObject({ revision: 3, title: "نسخة ٣" });
    const j = await (await open("c1")).json();
    expect(j.revisions.map((r: { revision: number }) => r.revision)).toEqual([2, 1]);
    expect(j.revisions.map((r: { title: string }) => r.title)).toEqual(["نسخة ٢", "الأصل"]);
    for (const r of j.revisions) { expect(r.actor_id).toBe(u.id); expect(r.actor_name).toBe("User reviewer"); expect(r.created_at).toBeTruthy(); }
    expect(await count("SELECT COUNT(*) AS n FROM content_revisions WHERE content_id='c1'")).toBe(2);
  });
  it("an edit keeps the stored status and the reply reports that status, not a fixed value", async () => {
    await signIn("reviewer");
    await seed("c1", { status: "IMPORTED" });
    const res = await edit({ id: "c1", revision: 1, title: "أ", body: "أ" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ revision: 2, status: "IMPORTED", publication: "NONE" });
    const row = await db().prepare("SELECT status FROM content_items WHERE id=?").bind("c1").first<{ status: string }>();
    expect(row?.status).toBe("IMPORTED");
  });
  it("a stale edit is refused with 409 and makes no revision", async () => {
    await signIn("reviewer");
    await seed("c1");
    await edit({ id: "c1", revision: 1, title: "ب", body: "ب" });
    const res = await edit({ id: "c1", revision: 1, title: "ج", body: "ج" });
    expect(res.status).toBe(409);
    expect(await count("SELECT COUNT(*) AS n FROM content_revisions")).toBe(1);
  });
  it("the AI-assisted flag is stored, shown in the item and in the list, kept by an edit that does not declare it, and snapshotted in the revision", async () => {
    await signIn("reviewer");
    await seed("c1");
    expect((await (await open("c1")).json()).item.ai_assisted).toBe(0);
    const r1 = await edit({ id: "c1", revision: 1, title: "أ", body: "أ", aiAssisted: true });
    expect((await r1.json()).aiAssisted).toBe(true);
    expect((await item("c1"))?.ai_assisted).toBe(1);
    expect((await (await list()).json()).items[0].aiAssisted).toBe(true);
    await edit({ id: "c1", revision: 2, title: "ب", body: "ب" }); // no declaration: the flag stays
    expect((await item("c1"))?.ai_assisted).toBe(1);
    const revs = (await (await open("c1")).json()).revisions as { revision: number; ai_assisted: number }[];
    expect(revs.map((r) => [r.revision, r.ai_assisted])).toEqual([[2, 1], [1, 0]]); // each revision keeps the flag it had
  });
  it("clearing the AI flag without a text change is refused (400 AI_FLAG_NEEDS_TEXT_CHANGE); with a text change it works and the audit shows aiBefore 1", async () => {
    await signIn("reviewer");
    await seed("c1");
    await edit({ id: "c1", revision: 1, title: "أ", body: "نص أ", aiAssisted: true }); // now revision 2, flag 1
    const same = await edit({ id: "c1", revision: 2, title: "أ", body: "نص أ", aiAssisted: false }); // text unchanged
    expect(same.status).toBe(400);
    expect((await same.json()).error).toBe("AI_FLAG_NEEDS_TEXT_CHANGE");
    const spaced = await edit({ id: "c1", revision: 2, title: "  أ ", body: "نص أ  ", aiAssisted: false }); // only spaces differ
    expect(spaced.status).toBe(400);
    expect(await item("c1")).toMatchObject({ revision: 2, ai_assisted: 1 });
    expect(await count("SELECT COUNT(*) AS n FROM content_revisions")).toBe(1); // the refused saves made no revision
    const ok = await edit({ id: "c1", revision: 2, title: "أ", body: "نص أ بعد مراجعة بشرية", aiAssisted: false });
    expect(ok.status).toBe(200);
    expect(await item("c1")).toMatchObject({ revision: 3, ai_assisted: 0 });
    const last = (await db().prepare("SELECT detail_json FROM audit_events WHERE action='CONTENT_EDIT' ORDER BY seq DESC LIMIT 1").first<{ detail_json: string }>())!;
    expect(JSON.parse(last.detail_json)).toMatchObject({ from: 2, to: 3, aiBefore: 1, aiAfter: 0 });
  });
  it("keeping the flag set (true) with the same text is still allowed, and setting it on an unflagged item needs no text change", async () => {
    await signIn("reviewer");
    await seed("c1");
    expect((await edit({ id: "c1", revision: 1, title: "عنوان c1", body: "نص طويل لا يظهر في القائمة", aiAssisted: true })).status).toBe(200);
    expect((await edit({ id: "c1", revision: 2, title: "عنوان c1", body: "نص طويل لا يظهر في القائمة", aiAssisted: true })).status).toBe(200);
    expect(await item("c1")).toMatchObject({ revision: 3, ai_assisted: 1 });
  });
  it("restoring a revision restores its flag, and the audit row records the flag", async () => {
    await signIn("reviewer");
    await seed("c1");
    await edit({ id: "c1", revision: 1, title: "أ", body: "أ", aiAssisted: true });
    expect((await edit({ id: "c1", revision: 2, restoreRevision: 1 })).status).toBe(200); // revision 1 = the original, not AI-assisted
    expect(await item("c1")).toMatchObject({ revision: 3, title: "عنوان c1", ai_assisted: 0 });
    const rows = (await db().prepare("SELECT action,detail_json FROM audit_events WHERE action IN ('CONTENT_EDIT','CONTENT_RESTORE') ORDER BY seq").all<{ action: string; detail_json: string }>()).results;
    expect(rows.map((r) => r.action)).toEqual(["CONTENT_EDIT", "CONTENT_RESTORE"]);
    expect(JSON.parse(rows[0].detail_json)).toMatchObject({ from: 1, to: 2, aiBefore: 0, aiAfter: 1 });
    expect(JSON.parse(rows[1].detail_json)).toMatchObject({ aiBefore: 1, aiAfter: 0 });
  });
  it("a non-boolean aiAssisted is refused with 400 and nothing changes", async () => {
    await signIn("reviewer");
    await seed("c1");
    for (const v of ["yes", 1, null]) expect((await edit({ id: "c1", revision: 1, title: "أ", body: "أ", aiAssisted: v })).status).toBe(400);
    expect(await item("c1")).toMatchObject({ revision: 1, ai_assisted: 0 });
  });
  it("a learner and an anonymous caller cannot edit: 403, no revision, no change", async () => {
    await seed("c1");
    expect((await edit({ id: "c1", revision: 1, title: "أ", body: "أ" })).status).toBe(403);
    await signIn("learner");
    const res = await edit({ id: "c1", revision: 1, title: "أ", body: "أ", aiAssisted: true });
    expect([res.status, (await res.json()).error]).toEqual([403, "REVIEWER_ACCESS_REQUIRED"]);
    expect(await count("SELECT COUNT(*) AS n FROM content_revisions")).toBe(0);
    expect(await item("c1")).toMatchObject({ revision: 1, ai_assisted: 0 });
  });
  it("every other editorial role and admin may edit (rbac content.edit)", async () => {
    for (const role of ["researcher", "scholar", "admin"] as const) {
      await signIn(role);
      await seed("c-" + role);
      expect((await edit({ id: "c-" + role, revision: 1, title: "أ", body: "أ" })).status, role).toBe(200);
    }
  });
});

describe("page and wiring (source checks, no render runner)", () => {
  it("/admin/content is a known route, in the route chain and in the nav for editorial roles and admin", () => {
    expect(isKnownRoute(["admin", "content"])).toBe(true);
    expect(read("components/experience.tsx")).toContain("path==='/admin/content'");
    expect(ADMIN_NAV.find((i) => i.href === "/admin/content")!.label).not.toMatch(/[A-Za-z]/);
    expect(visibleNav("reviewer").map((i) => i.href)).toContain("/admin/content");
    expect(visibleNav("learner")).toEqual([]);
  });
  it("the page uses AdminShell, AdminState and the existing editor, and shows the AI-assisted and draft labels", () => {
    const page = read("components/admin-content.tsx");
    expect(page).toContain("<AdminShell>");
    expect(page).toContain("<AdminState");
    expect(page).toContain("<EditorPanel id={openId} />");
    expect(page).toContain("AI_LABEL");
    expect(page).toContain("DRAFT_LABEL");
    expect(page).not.toMatch(/publish|release/i);
  });
  it("the editor shows the editor name and the AI label per revision, has the declaration checkbox and the scripture rule, and sends no text of its own", () => {
    const ed = read("components/editor-panel.tsx");
    expect(ed).toContain("export const AI_LABEL='بمساعدة الذكاء الاصطناعي");
    expect(ed).toContain("استُبدلت بواسطة: {h.actor_name");
    expect(ed).not.toContain("عدّلها:");
    expect(ed).toContain("AI_FLAG_NEEDS_TEXT_CHANGE");
    expect(read("components/admin-content.tsx")).toContain("'حالة أخرى: ' + s");
    expect(ed).toContain("h.ai_assisted===1");
    expect(ed).toContain("aiAssisted:restoreRevision===undefined?ai:undefined");
    expect(ed).toContain("لا يُكتب نص قرآني أو حديثي بالآلة");
    expect(ed).not.toMatch(/openai|anthropic|generate|completion/i);
  });
});
