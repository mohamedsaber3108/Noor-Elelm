import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CorrectionForm } from "@/components/corrections";
import { CORRECTION_CONSENT_AR } from "@/lib/privacy-text";
import { mount, statusTexts, submit, type, type Mounted } from "./dom";

// O19-13b: the first DOM render tests. The correction form is the one form every signed-in reader can send.
let m: Mounted | undefined;
afterEach(() => { m?.unmount(); m = undefined; vi.unstubAllGlobals(); });

const reply = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const parts = (c: HTMLElement) => ({
  form: c.querySelector("form")!,
  message: c.querySelector("textarea")!,
  source: c.querySelector("input[type=url]") as HTMLInputElement,
  button: c.querySelector("form button") as HTMLButtonElement,
});
const LONG = "The verse number in the second line is wrong here.";

describe("correction form (DOM render)", () => {
  it("renders the item id, the consent line, and a send button that stays off under 20 characters", async () => {
    m = await mount(createElement(CorrectionForm, { id: "item-42" }));
    const p = parts(m.container);
    expect(m.container.textContent).toContain("item-42");
    expect(m.container.textContent).toContain(CORRECTION_CONSENT_AR);
    expect(p.button.disabled).toBe(true);
    await type(p.message, "too short");
    expect(p.button.disabled).toBe(true);
    await type(p.message, LONG);
    expect(p.button.disabled).toBe(false);
  });
  it("sends the item id, message and source, then clears the form and thanks the reader", async () => {
    const fetch = reply(200, { ok: true });
    vi.stubGlobal("fetch", fetch);
    m = await mount(createElement(CorrectionForm, { id: "item-42" }));
    const p = parts(m.container);
    await type(p.message, LONG);
    await type(p.source, "https://example.org/ref");
    await submit(p.form);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/corrections");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ contentId: "item-42", message: LONG, sourceUrl: "https://example.org/ref" });
    expect(statusTexts(m.container).join(" ")).toContain("وصل البلاغ إلى سجل المراجعة");
    expect(p.message.value).toBe("");
    expect(p.source.value).toBe("");
  });
  it("asks a signed-out reader to sign in, with a link back to this form", async () => {
    vi.stubGlobal("fetch", reply(401));
    m = await mount(createElement(CorrectionForm, { id: "item-42" }));
    const p = parts(m.container);
    await type(p.message, LONG);
    await submit(p.form);
    expect(statusTexts(m.container).join(" ")).toContain("سجّل الدخول أولًا");
    const link = m.container.querySelector("[role=status] a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/login?return_to=" + encodeURIComponent("/corrections/item-42"));
    expect(p.message.value).toBe(LONG); // kept, so nothing is lost
  });
  it("says reports are paused when the feature is off, in Arabic and English", async () => {
    vi.stubGlobal("fetch", reply(503, { error: "FEATURE_OFF" }));
    m = await mount(createElement(CorrectionForm, { id: "item-42" }));
    const p = parts(m.container);
    await type(p.message, LONG);
    await submit(p.form);
    const s = statusTexts(m.container).join(" ");
    expect(s).toContain("متوقف مؤقتًا");
    expect(s).toContain("Correction reports are paused");
  });
  it("shows the saving state and blocks a second send while the request is out", async () => {
    let done!: (r: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>((r) => { done = r; }));
    vi.stubGlobal("fetch", fetch);
    m = await mount(createElement(CorrectionForm, { id: "item-42" }));
    const p = parts(m.container);
    await type(p.message, LONG);
    await submit(p.form);
    expect(p.button.textContent).toBe("جار الحفظ…");
    expect(p.button.disabled).toBe(true);
    await act(async () => { p.button.click(); }); // a person clicking again: the disabled button does nothing
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => { done(new Response("{}", { status: 200 })); });
    expect(p.button.textContent).toBe("إرسال البلاغ");
  });
  it("treats a 503 that is not FEATURE_OFF as a failed save, not as paused", async () => {
    vi.stubGlobal("fetch", reply(503, { error: "BUSY" }));
    m = await mount(createElement(CorrectionForm, { id: "item-42" }));
    const p = parts(m.container);
    await type(p.message, LONG);
    await submit(p.form);
    const s = statusTexts(m.container).join(" ");
    expect(s).toContain("تعذر حفظ البلاغ");
    expect(s).not.toContain("متوقف مؤقتًا");
  });
  it("says the save failed on a server error and keeps the text", async () => {
    vi.stubGlobal("fetch", reply(500));
    m = await mount(createElement(CorrectionForm, { id: "item-42" }));
    const p = parts(m.container);
    await type(p.message, LONG);
    await submit(p.form);
    expect(statusTexts(m.container).join(" ")).toContain("تعذر حفظ البلاغ");
    expect(p.message.value).toBe(LONG);
    expect(p.button.disabled).toBe(false);
  });
});
