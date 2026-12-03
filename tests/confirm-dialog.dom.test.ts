import { act, createElement, useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIRM_TEXT, useConfirm } from "@/components/confirm-dialog";
import { click, mount, type Mounted } from "./dom";

// NOOR-SHR-02 (matrix S02): the Arabic RTL confirm dialog that replaces window.confirm.
let m: Mounted | undefined;
afterEach(() => { m?.unmount(); m = undefined; });

/** A tiny page: one button asks, and the answer is written out. */
function Page() {
  const [confirm, dialog] = useConfirm();
  const [answer, setAnswer] = useState("none");
  return createElement("div", null, dialog,
    createElement("button", { id: "ask", onClick: async () => setAnswer(String(await confirm({ message: "حذف المسودة؟", confirmLabel: "حذف" }))) }, "اسأل"),
    createElement("output", { id: "answer" }, answer));
}
const q = (sel: string) => m!.container.querySelector(sel) as HTMLElement | null;
const answer = () => q("#answer")!.textContent;

/** A page that keeps every answer, to count how many times each ask settles. */
const answers: string[] = [];
const holder: { ask?: (m: string) => Promise<boolean> } = {};
const ask = (msg: string) => holder.ask!(msg);
function Counter() {
  const [confirm, dialog] = useConfirm();
  useEffect(() => { holder.ask = (msg) => confirm(msg); }, [confirm]);
  return createElement("div", null, dialog);
}
describe("confirm dialog (DOM render)", () => {
  it("opens as a labelled, right-to-left Arabic modal with focus on cancel", async () => {
    m = await mount(createElement(Page));
    expect(q("dialog")).toBeNull();
    await click(q("#ask")!);
    const d = q("dialog") as HTMLDialogElement;
    expect(d.open).toBe(true);
    expect(d.getAttribute("dir")).toBe("rtl");
    expect(d.getAttribute("lang")).toBe("ar");
    expect(d.getAttribute("role")).toBe("alertdialog");
    expect(document.getElementById(d.getAttribute("aria-labelledby")!)!.textContent).toBe(CONFIRM_TEXT.title);
    expect(document.getElementById(d.getAttribute("aria-describedby")!)!.textContent).toBe("حذف المسودة؟");
    const buttons = [...d.querySelectorAll("button")].map((b) => b.textContent);
    expect(buttons).toEqual([CONFIRM_TEXT.cancel, "حذف"]);
    expect(document.activeElement?.textContent).toBe(CONFIRM_TEXT.cancel);
  });
  it("answers yes on the confirm button, closes, and gives focus back to the asking button", async () => {
    m = await mount(createElement(Page));
    q("#ask")!.focus();
    await click(q("#ask")!);
    await click([...q("dialog")!.querySelectorAll("button")][1] as HTMLElement);
    expect(answer()).toBe("true");
    expect(q("dialog")).toBeNull();
    expect(document.activeElement).toBe(q("#ask"));
  });
  it("when the asking button is gone, focus falls back to the page start, then the body (never lost)", async () => {
    m = await mount(createElement(Page));
    const main = document.createElement("div");
    main.id = "main-content"; main.tabIndex = -1;
    document.body.appendChild(main);
    q("#ask")!.focus();
    await click(q("#ask")!);
    q("#ask")!.remove(); // the row went away while the dialog was open
    await click([...q("dialog")!.querySelectorAll("button")][1] as HTMLElement);
    expect(document.activeElement).toBe(main);
    main.remove();
  });
  it("with no page start either, focus falls back to the body", async () => {
    m = await mount(createElement(Page));
    q("#ask")!.focus();
    await click(q("#ask")!);
    const asker = q("#ask")!;
    const spy = vi.spyOn(HTMLElement.prototype, "focus");
    asker.remove();
    await click([...q("dialog")!.querySelectorAll("button")][0] as HTMLElement);
    const targets = spy.mock.contexts as unknown[];
    expect(targets).toContain(document.body); // the fallback asked the body, not the removed button
    expect(targets).not.toContain(asker);
    spy.mockRestore();
  });
  it("answers no on cancel", async () => {
    m = await mount(createElement(Page));
    await click(q("#ask")!);
    await click([...q("dialog")!.querySelectorAll("button")][0] as HTMLElement);
    expect(answer()).toBe("false");
    expect(q("dialog")).toBeNull();
  });
  it("Esc settles the ask once, even when keydown and the cancel event both fire", async () => {
    answers.length = 0;
    m = await mount(createElement(Counter));
    let p!: Promise<boolean>;
    await act(async () => { p = ask("هل أنت متأكد؟"); });
    p.then((v) => answers.push(String(v)));
    const d = q("dialog")!;
    await act(async () => {
      d.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      d.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    await act(async () => { await p; });
    expect(answers).toEqual(["false"]);
  });
  it("a second ask while one is open answers the first no and shows the new message", async () => {
    m = await mount(createElement(Counter));
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await act(async () => { first = ask("الأول؟"); });
    await act(async () => { second = ask("الثاني؟"); });
    expect(await first).toBe(false);
    expect(q("dialog")!.textContent).toContain("الثاني؟");
    expect(document.activeElement?.textContent).toBe(CONFIRM_TEXT.cancel);
    await click([...q("dialog")!.querySelectorAll("button")][1] as HTMLElement);
    expect(await second).toBe(true);
  });
  it("answers no when the page goes away while it is asking", async () => {
    m = await mount(createElement(Counter));
    let p!: Promise<boolean>;
    await act(async () => { p = ask("هل أنت متأكد؟"); });
    m.unmount(); m = undefined;
    expect(await p).toBe(false);
  });
  it("answers no on Esc, and on the browser's own cancel event", async () => {
    m = await mount(createElement(Page));
    await click(q("#ask")!);
    await act(async () => { q("dialog")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(answer()).toBe("false");
    await click(q("#ask")!);
    await act(async () => { q("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true })); });
    expect(answer()).toBe("false");
    expect(q("dialog")).toBeNull();
  });
});
