/**
 * Engines (NOR-ENG-01). An engine is a named module that listens to events on a small in-process bus.
 * Event names are fixed here, written noun.past_verb. Add a name here before anything emits it.
 */
export const EVENTS = [
  "content.revision_saved",
  "content.review_decided",
  "correction.submitted",
  "user.role_changed",
  "user.suspended",
] as const;

export type EventName = (typeof EVENTS)[number];
export type Handler = (payload: unknown) => void;

/** What an engine sees: it can listen and emit. Its handlers are skipped while it is disabled, and a throw lands in its health. */
export interface EngineBus {
  subscribe(event: EventName, handler: Handler): () => void;
  emit(event: EventName, payload?: unknown): void;
}

/** last_error is a short code (an error name or "handler_failed"), never a raw message. The full error goes to the server log. */
export type Health = { last_ok_at: string | null; last_error: string | null; last_error_at: string | null };

export interface Engine {
  name: string;
  description: string;
  version: string;
  enabled: boolean;
  setup(bus: EngineBus): void;
  health: Health;
}

export type EngineStatus = Pick<Engine, "name" | "description" | "version" | "enabled"> & { health: Health };
