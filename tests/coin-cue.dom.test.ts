import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnowledgeGame } from "@/components/game-page";
import { click, mount, type Mounted } from "./dom";

// F03 rest: the coin cue shows only when an answer raises the balance (render test).
let m: Mounted | undefined;
afterEach(() => { m?.unmount(); m = undefined; vi.unstubAllGlobals(); });

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
function server(balanceAfter: number) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.startsWith("/api/me")) return json(200, { coins: 3 });
    if (url.startsWith("/api/quiz/next")) return json(200, { question: { id: "q1", level: "سهل", type: "choice", prompt: "سؤال؟", options: [{ key: "1", label: "أ" }, { key: "2", label: "ب" }], hint: "" }, token: "t1" });
    if (url.startsWith("/api/quiz/answer")) return json(200, { correct: true, explanation: "شرح", source: "https://example.org", balance: balanceAfter });
    return json(404, {});
  }));
}
const balance = (c: HTMLElement) => c.querySelector(".game-aside strong") as HTMLElement;
const play = async (c: HTMLElement) => {
  const startButton = [...c.querySelectorAll("button")].find((b) => b.textContent?.includes("ابدأ")) as HTMLButtonElement;
  await click(startButton);
  await click(c.querySelector(".options button") as HTMLElement);
  await click([...c.querySelectorAll("button")].find((b) => b.textContent?.includes("تحقق من الإجابة")) as HTMLElement);
};

describe("coin earned cue (DOM render)", () => {
  it("starts without the cue", async () => {
    server(4);
    m = await mount(createElement(KnowledgeGame));
    expect(balance(m.container).textContent).toBe("3");
    expect(balance(m.container).classList.contains("coin-earned")).toBe(false);
  });
  it("adds the cue when an answer raises the balance", async () => {
    server(4);
    m = await mount(createElement(KnowledgeGame));
    await play(m.container);
    expect(balance(m.container).textContent).toBe("4");
    expect(balance(m.container).classList.contains("coin-earned")).toBe(true);
  });
  it("clears the cue when the reader picks another level", async () => {
    server(4);
    m = await mount(createElement(KnowledgeGame));
    await play(m.container);
    expect(balance(m.container).classList.contains("coin-earned")).toBe(true);
    await click([...m.container.querySelectorAll(".level-tabs button")][1] as HTMLElement);
    expect(balance(m.container).classList.contains("coin-earned")).toBe(false);
  });
  it("adds no cue when the balance did not change (a point is not given twice)", async () => {
    server(3);
    m = await mount(createElement(KnowledgeGame));
    await play(m.container);
    expect(balance(m.container).textContent).toBe("3");
    expect(balance(m.container).classList.contains("coin-earned")).toBe(false);
  });
});
