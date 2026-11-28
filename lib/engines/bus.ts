import { EVENTS, type EventName, type Handler } from "./types";

/** Who a handler belongs to. The bus asks `enabled` before each call and reports a throw through `onError`. */
export type Owner = { enabled: () => boolean; onError: (e: unknown) => void; onOk?: () => void };

type Entry = { handler: Handler; owner?: Owner };

/**
 * Synchronous bus. emit runs the handlers in subscribe order. A handler that throws is caught,
 * logged and reported to its owner, and the next handler still runs.
 * shortcut: handlers must be sync; an async handler's rejection is not caught here. Upgrade when an engine needs async work.
 */
export function createBus() {
  const handlers = new Map<EventName, Entry[]>();
  return {
    subscribe(event: EventName, handler: Handler, owner?: Owner): () => void {
      if (!(EVENTS as readonly string[]).includes(event)) throw new Error(`UNKNOWN_EVENT: ${event}`);
      const entry: Entry = { handler, owner };
      handlers.set(event, [...(handlers.get(event) ?? []), entry]);
      return () => { handlers.set(event, (handlers.get(event) ?? []).filter((e) => e !== entry)); };
    },
    emit(event: EventName, payload?: unknown): void {
      for (const { handler, owner } of handlers.get(event) ?? []) {
        try {
          if (owner && !owner.enabled()) continue;
          handler(payload);
          owner?.onOk?.();
        } catch (e) {
          console.error(`engine handler failed on ${event}`, e);
          try { owner?.onError(e); } catch { /* the error recorder must not stop the others */ }
        }
      }
    },
    clear(): void { handlers.clear(); },
  };
}

export const bus = createBus();
