import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminQuestions } from "@/components/admin-questions";
import { CONFIRM_TEXT } from "@/components/confirm-dialog";
import { click, mount, type Mounted } from "./dom";

// PR 80 judges, low: the retire prompt is tested by what a person sees and does, not by source text.
let m: Mounted | undefined;
afterEach(() => { m?.unmount(); m = undefined; vi.unstubAllGlobals(); });

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const q = (id: string, question: string) => ({ id, digest: "d" + id, level: "سهل", type: "choice", question, options: [{ key: "1", label: "أ" }, { key: "2", label: "ب" }], correctKey: "1", hint: "", explanation: "شرح", sourceUrl: "https://example.org/a", status: "DRAFT", reviewedBy: null });
type Call = { url: string; method: string; body?: Record<string, unknown> };
function server(questions: ReturnType<typeof q>[]) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.startsWith("/api/auth/session")) return json(200, { user: { role: "admin" } });
    if (url.startsWith("/api/admin/questions") && method === "GET") return json(200, { questions, total: questions.length, page: 1, pageSize: 25, counts: {}, can: { approve: false } });
    if (url === "/api/admin/questions" && method === "PUT") return json(200, { ok: true });
    return json(404, {});
  }));
  return calls;
}
const retireButton = (c: HTMLElement) => [...c.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith("إيقاف: ")) as HTMLButtonElement;
const dialog = () => document.querySelector("dialog.noor-dialog") as HTMLDialogElement | null;
const dialogButtons = () => [...dialog()!.querySelectorAll("button")];
const puts = (calls: Call[]) => calls.filter((c) => c.method === "PUT");

describe("retire a question (DOM behaviour)", () => {
  it("asks first, naming the question, and does nothing on cancel", async () => {
    const calls = server([q("q1", "ما عدد أركان الإسلام؟")]);
    m = await mount(createElement(AdminQuestions));
    await click(retireButton(m.container));
    expect(dialog()!.open).toBe(true);
    expect(dialog()!.textContent).toContain("إيقاف السؤال «ما عدد أركان الإسلام؟»؟");
    expect(puts(calls)).toHaveLength(0);
    await click(dialogButtons().find((b) => b.textContent === CONFIRM_TEXT.cancel)!);
    expect(dialog()).toBeNull();
    expect(puts(calls)).toHaveLength(0);
  });
  it("after cancel, focus is back on the retire button that asked", async () => {
    server([q("q1", "ما عدد أركان الإسلام؟")]);
    m = await mount(createElement(AdminQuestions));
    const btn = retireButton(m.container);
    btn.focus();
    await click(btn);
    await click(dialogButtons().find((b) => b.textContent === CONFIRM_TEXT.cancel)!);
    expect(document.activeElement).toBe(btn);
  });
  it("retires only after the confirm button, sending the id and the retire action", async () => {
    const calls = server([q("q1", "ما عدد أركان الإسلام؟")]);
    m = await mount(createElement(AdminQuestions));
    await click(retireButton(m.container));
    await click(dialogButtons().find((b) => b.textContent === "إيقاف السؤال")!);
    expect(puts(calls)).toHaveLength(1);
    expect(puts(calls)[0].body).toEqual({ id: "q1", action: "retire" });
    expect(m.container.textContent).toContain("تم إيقاف السؤال.");
  });
  it("cuts a long question at 80 characters, whole letters only, with an ellipsis", async () => {
    server([q("q2", "😀".repeat(100))]);
    m = await mount(createElement(AdminQuestions));
    await click(retireButton(m.container));
    const text = dialog()!.textContent!;
    expect(text).toContain("«" + "😀".repeat(80) + "…»؟");
    expect(text).not.toContain("😀".repeat(81));
  });
  it("an empty question falls back to the plain wording", async () => {
    server([q("q3", "   ")]);
    m = await mount(createElement(AdminQuestions));
    await click(retireButton(m.container));
    expect(dialog()!.textContent).toContain("إيقاف هذا السؤال؟");
    expect(dialog()!.textContent).not.toContain("«");
  });
});
