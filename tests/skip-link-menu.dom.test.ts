import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type Mounted } from "./dom";

// F10 follow-up from the PR 73 judges: a skip link to the main content (WCAG 2.4.1),
// and Esc closes the phone menu and gives focus back to the menu button.
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams() }));

let m: Mounted | undefined;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 401, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { m?.unmount(); m = undefined; vi.unstubAllGlobals(); });

const render = async () => {
  const { default: Experience } = await import("@/components/experience");
  m = await mount(createElement(Experience));
  return m.container;
};
const menuButton = (c: HTMLElement) => c.querySelector("button.mobile-menu") as HTMLButtonElement;
const press = async (key: string) => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); }); };

describe("skip link and phone menu keys (DOM render)", () => {
  it("puts a skip link first, before the header, pointing at the page content", async () => {
    const c = await render();
    const first = c.querySelector("a, button, input, select, textarea") as HTMLAnchorElement;
    expect(first.className).toBe("skip-link");
    expect(first.getAttribute("href")).toBe("#main-content");
    expect(first.textContent).toBe("انتقل إلى المحتوى الرئيسي");
    expect(first.compareDocumentPosition(c.querySelector("header")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("the target holds the page and can take focus, so the next Tab starts inside the page", async () => {
    const c = await render();
    const target = c.querySelector("#main-content") as HTMLElement;
    expect(target.getAttribute("tabindex")).toBe("-1");
    expect(target.querySelector("main")).not.toBeNull();
    expect(target.querySelector("header")).toBeNull();
    expect(target.querySelector("footer")).toBeNull();
    target.focus();
    expect(document.activeElement).toBe(target);
  });
  it("writes the real header height (staff notice row included) for the skip target's scroll margin", async () => {
    const c = await render();
    const header = c.querySelector("header") as HTMLElement;
    expect(header.querySelector(".staff-notice-row")).not.toBeNull(); // the notice row is inside the measured header
    expect(document.documentElement.style.getPropertyValue("--noor-header-block")).toBe(header.offsetHeight + "px");
  });
  it("Esc closes the open phone menu and gives focus back to the menu button", async () => {
    const c = await render();
    const btn = menuButton(c);
    expect(btn.getAttribute("aria-controls")).toBe("mobile-panel");
    await act(async () => { btn.click(); });
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const panel = c.querySelector("#mobile-panel") as HTMLElement;
    expect(panel).not.toBeNull();
    (panel.querySelector("a") as HTMLAnchorElement).focus();
    await press("Escape");
    expect(c.querySelector("#mobile-panel")).toBeNull();
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(btn);
  });
  it("listens for keys only while the menu is open, and stops on close and on unmount", async () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const c = await render();
    const keydowns = (spy: typeof add) => spy.mock.calls.filter(([t]) => t === "keydown").length;
    const before = keydowns(add);
    await act(async () => { menuButton(c).click(); });
    expect(keydowns(add)).toBe(before + 1);
    await press("Escape");
    expect(keydowns(remove)).toBeGreaterThanOrEqual(1);
    await act(async () => { menuButton(c).click(); });
    const removedBefore = keydowns(remove);
    m!.unmount(); m = undefined;
    expect(keydowns(remove)).toBe(removedBefore + 1);
    add.mockRestore(); remove.mockRestore();
  });
  it("Esc on the language select inside the menu is left to the select, and the menu stays open", async () => {
    const c = await render();
    await act(async () => { menuButton(c).click(); });
    const select = c.querySelector("#mobile-panel select") as unknown as HTMLSelectElement;
    expect(select).not.toBeNull();
    select.focus();
    await act(async () => { select.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(c.querySelector("#mobile-panel")).not.toBeNull();
    expect(document.activeElement).toBe(select);
    await press("Escape"); // Esc anywhere else still closes it
    expect(c.querySelector("#mobile-panel")).toBeNull();
  });
  it("other keys leave the menu open, and Esc does nothing while it is closed", async () => {
    const c = await render();
    const btn = menuButton(c);
    await press("Escape");
    expect(c.querySelector("#mobile-panel")).toBeNull();
    expect(document.activeElement).not.toBe(btn); // closed menu: Esc does not move focus
    await act(async () => { btn.click(); });
    await press("Enter");
    await press("Tab");
    expect(c.querySelector("#mobile-panel")).not.toBeNull();
  });
});
