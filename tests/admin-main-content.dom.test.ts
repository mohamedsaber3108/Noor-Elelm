import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, type Mounted } from "./dom";

// PR 80 judges, low: the confirm dialog hands focus back to #main-content when the asking button is gone,
// so #main-content must exist on the admin pages too. They render inside Experience like every page.
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/questions", useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams() }));

let m: Mounted | undefined;
afterEach(() => { m?.unmount(); m = undefined; vi.unstubAllGlobals(); });

describe("#main-content on an admin page (DOM render)", () => {
  it("wraps the admin page, can take focus, and holds no header or footer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 401, headers: { "Content-Type": "application/json" } })));
    const { default: Experience } = await import("@/components/experience");
    m = await mount(createElement(Experience));
    const target = m.container.querySelector("#main-content") as HTMLElement;
    expect(target).not.toBeNull();
    expect(target.getAttribute("tabindex")).toBe("-1");
    expect(target.querySelector("main")).not.toBeNull();
    expect(target.querySelector("header")).toBeNull();
    expect(target.querySelector("footer")).toBeNull();
    target.focus();
    expect(document.activeElement).toBe(target);
  });
});
