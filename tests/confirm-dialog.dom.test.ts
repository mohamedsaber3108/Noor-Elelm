import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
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

describe("confirm dialog (DOM render)", () => {
  it("opens as a labelled, right-to-left Arabic modal with focus on cancel", async () => {
    m = await mount(createElement(Page));
    expect(q("dialog")).toBeNull();
    await click(q("#ask")!);
    const d = q("dialog") as HTMLDialogElement;
    expect(d.open).toBe(true);
    expect(d.getAttribute("dir")).toBe("rtl");
    expect(d.getAttribute("lang")).toBe("ar");
    expect(q("#" + d.getAttribute("aria-labelledby"))!.textContent).toBe(CONFIRM_TEXT.title);
    expect(q("#" + d.getAttribute("aria-describedby"))!.textContent).toBe("حذف المسودة؟");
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
  it("answers no on cancel", async () => {
    m = await mount(createElement(Page));
    await click(q("#ask")!);
    await click([...q("dialog")!.querySelectorAll("button")][0] as HTMLElement);
    expect(answer()).toBe("false");
    expect(q("dialog")).toBeNull();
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
