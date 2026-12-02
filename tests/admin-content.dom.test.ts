import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminContent } from "@/components/admin-content";
import { AI_LABEL, DRAFT_LABEL } from "@/components/editor-panel";
import { STATE_TEXT } from "@/lib/admin-shell";
import { choose, click, mount, statusTexts, type, type Mounted } from "./dom";

// O19-11c rest: render tests for the content admin list and its editor (NOOR-ADM-04), on the happy-dom runner (O19-13b).
let m: Mounted | undefined;
afterEach(() => { m?.unmount(); m = undefined; vi.unstubAllGlobals(); });

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const LIST = {
  items: [
    { id: "c1", title: "سيرة مختصرة", world: "sirah", status: "NEEDS_REVIEW", revision: 3, aiAssisted: true, updatedAt: null },
    { id: "c2", title: "مادة أخرى", world: "prophets", status: "SOMETHING_NEW", revision: 1, aiAssisted: false, updatedAt: null },
  ],
  total: 30, page: 1, pageSize: 25, statuses: ["NEEDS_REVIEW", "SOMETHING_NEW"], worlds: ["sirah", "prophets"],
};
const ITEM = { item: { id: "c1", title: "سيرة مختصرة", body: "نص المسودة", revision: 3, source_file_id: "f", source_locator: "l", ai_assisted: 1 }, revisions: [{ id: "r2", revision: 2, title: "قديم", created_at: "2026-11-30", actor_name: "محرر", ai_assisted: 0 }] };

type Call = { url: string; method: string; body?: unknown };
/** A small fake server: the list, one content item, and a PUT that answers what the test asks. */
function server(opts: { list?: number; put?: () => Response } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.startsWith("/api/auth/session")) return json(200, { user: { role: "admin" } });
    if (url.startsWith("/api/admin/content/items")) return opts.list ? json(opts.list, {}) : json(200, LIST);
    if (url.startsWith("/api/admin/content?id=")) return json(200, ITEM);
    if (url === "/api/admin/content" && method === "PUT") return opts.put ? opts.put() : json(200, { id: "c1", revision: 4, status: "NEEDS_REVIEW", publication: "NONE", aiAssisted: true }); // the real success body
    return json(404, {});
  }));
  return calls;
}
const lists = (calls: Call[]) => calls.filter((c) => c.url.startsWith("/api/admin/content/items"));
const openEditor = async (c: HTMLElement) => {
  await click(c.querySelector("button[aria-label='فتح في المحرر: سيرة مختصرة']") as HTMLButtonElement);
  return c.querySelector("[aria-label='المحرر']") as HTMLElement;
};

describe("content admin (DOM render)", () => {
  it("lists items with Arabic status names, the draft label and the AI declaration", async () => {
    server();
    m = await mount(createElement(AdminContent));
    const rows = [...m.container.querySelectorAll("tbody tr")].map((r) => r.textContent ?? "");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("يحتاج مراجعة");
    expect(rows[0]).toContain(DRAFT_LABEL);
    expect(rows[0]).toContain(AI_LABEL);
    expect(rows[1]).toContain("حالة أخرى: SOMETHING_NEW"); // an unknown status never borrows another label
    expect(rows[1]).not.toContain(AI_LABEL);
    expect(m.container.querySelector("caption")?.textContent).toBe("مواد المحتوى");
  });
  it("a filter change asks the server again with that status and goes back to page 1", async () => {
    const calls = server();
    m = await mount(createElement(AdminContent));
    await click([...m.container.querySelectorAll(".admin-pager button")].find((b) => b.textContent === "التالي") as HTMLButtonElement);
    expect(lists(calls).at(-1)!.url).toContain("page=2");
    await choose(m.container.querySelector("select") as HTMLSelectElement, "NEEDS_REVIEW");
    const last = lists(calls).at(-1)!.url;
    expect(last).toContain("status=NEEDS_REVIEW");
    expect(last).toContain("page=1");
  });
  it("shows the denied state with a sign-in link back to this page on 401", async () => {
    server({ list: 401 });
    m = await mount(createElement(AdminContent));
    expect(m.container.textContent).toContain(STATE_TEXT.denied);
    expect(m.container.querySelector("a[href='/login?return_to=%2Fadmin%2Fcontent']")).not.toBeNull();
    expect(m.container.querySelector("table")).toBeNull();
  });
  it("opens the editor, moves focus to it, and saves a new revision with the text and the AI flag", async () => {
    const calls = server();
    m = await mount(createElement(AdminContent));
    const editor = await openEditor(m.container);
    expect(document.activeElement).toBe(editor);
    const title = editor.querySelector("input:not([type=checkbox])") as HTMLInputElement;
    expect(title.value).toBe("سيرة مختصرة");
    await type(editor.querySelector("textarea")!, "نص معدل بعد المراجعة");
    await click([...editor.querySelectorAll("button")].find((b) => b.textContent?.startsWith("احفظ نسخة جديدة"))!);
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toEqual({ id: "c1", revision: 3, title: "سيرة مختصرة", body: "نص معدل بعد المراجعة", aiAssisted: true });
    expect(statusTexts(editor).join(" ")).toContain("بقيت المادة غير منشورة");
  });
  it("will not save an empty title or text", async () => {
    server();
    m = await mount(createElement(AdminContent));
    const editor = await openEditor(m.container);
    const save = [...editor.querySelectorAll("button")].find((b) => b.textContent?.startsWith("احفظ نسخة جديدة"))!;
    expect(save.disabled).toBe(false);
    await type(editor.querySelector("input:not([type=checkbox])") as HTMLInputElement, "   ");
    expect(save.disabled).toBe(true);
  });
  it("explains the AI flag rule when the server refuses to drop the flag without a text change", async () => {
    const calls = server({ put: () => json(400, { error: "AI_FLAG_NEEDS_TEXT_CHANGE" }) });
    m = await mount(createElement(AdminContent));
    const editor = await openEditor(m.container);
    await click(editor.querySelector("input[type=checkbox]") as HTMLInputElement);
    await click([...editor.querySelectorAll("button")].find((b) => b.textContent?.startsWith("احفظ نسخة جديدة"))!);
    expect((calls.find((c) => c.method === "PUT")!.body as Record<string, unknown>).aiAssisted).toBe(false);
    expect(statusTexts(editor).join(" ")).toContain("لا يُزال إقرار «بمساعدة الذكاء الاصطناعي» دون تعديل العنوان أو النص");
  });
  it("says the save did not happen on a revision conflict, and keeps the edit", async () => {
    server({ put: () => json(409, { error: "REVISION_CONFLICT" }) });
    m = await mount(createElement(AdminContent));
    const editor = await openEditor(m.container);
    await type(editor.querySelector("textarea")!, "تعديل لم يُحفظ");
    await click([...editor.querySelectorAll("button")].find((b) => b.textContent?.startsWith("احفظ نسخة جديدة"))!);
    expect(statusTexts(editor).join(" ")).toContain("لم تُحفظ التغييرات");
    expect(editor.querySelector("textarea")!.value).toBe("تعديل لم يُحفظ");
  });
  it("shows the denied state on 403 too", async () => {
    server({ list: 403 });
    m = await mount(createElement(AdminContent));
    expect(m.container.textContent).toContain(STATE_TEXT.denied);
  });
  it("shows the error state with a retry that asks again", async () => {
    const calls = server({ list: 500 });
    m = await mount(createElement(AdminContent));
    expect(m.container.textContent).toContain(STATE_TEXT.error);
    const before = lists(calls).length;
    await click([...m.container.querySelectorAll("button")].find((b) => b.textContent === "إعادة المحاولة")!);
    expect(lists(calls).length).toBe(before + 1);
  });
  it("restores an old revision as a new one, without sending the AI flag", async () => {
    const calls = server();
    m = await mount(createElement(AdminContent));
    const editor = await openEditor(m.container);
    expect(editor.querySelector(".revision-list")?.textContent).toContain("استُبدلت بواسطة: محرر");
    await click([...editor.querySelectorAll(".revision-list button")][0] as HTMLButtonElement);
    const put = calls.find((c) => c.method === "PUT")!.body as Record<string, unknown>;
    expect(put.restoreRevision).toBe(2);
    expect("aiAssisted" in put).toBe(false);
  });
  it("closing the editor reloads the list", async () => {
    const calls = server();
    m = await mount(createElement(AdminContent));
    await openEditor(m.container);
    const before = lists(calls).length;
    await click([...m.container.querySelectorAll("button")].find((b) => b.textContent === "إغلاق المحرر وتحديث القائمة")!);
    expect(lists(calls).length).toBe(before + 1);
    expect(m.container.querySelector("[aria-label='المحرر']")).toBeNull();
  });
});
