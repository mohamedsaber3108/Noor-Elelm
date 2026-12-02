// O19-13b: a small DOM render runner for React components (happy-dom, no browser).
// Name the test file *.dom.test.ts: vitest.config.ts runs those in the dom project.
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export type Mounted = { container: HTMLElement; root: Root; unmount: () => void };

/** Render an element into a fresh container in document.body. Effects run before this returns. */
export async function mount(el: ReactElement): Promise<Mounted> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(el); });
  return { container, root, unmount: () => { act(() => root.unmount()); container.remove(); } };
}

/** Type into a controlled input or textarea the way a person does: React sees an input event. */
export async function type(field: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Pick an option in a select the way a person does: React sees a change event. */
export async function choose(select: HTMLSelectElement, value: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

/** Click and let the async handler and its state updates finish. */
export async function click(el: HTMLElement): Promise<void> {
  await act(async () => { el.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

/** Submit a form and let the async handler and its state updates finish. */
export async function submit(form: HTMLFormElement): Promise<void> {
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

/** The text of every element with role="status", in order. */
export const statusTexts = (c: HTMLElement) => [...c.querySelectorAll("[role=status]")].map((e) => e.textContent?.trim() ?? "");
