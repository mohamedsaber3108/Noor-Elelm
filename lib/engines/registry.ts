import { bus } from "./bus";
import type { Engine, EngineBus, EngineStatus } from "./types";

const engines = new Map<string, Engine>();

/**
 * Puts a short code and a time in the engine's health. The raw message is never stored,
 * because /api/admin/engines shows health. The bus (or the caller) logs the full error server-side.
 */
export function recordError(engine: Engine, e: unknown): void {
  const name = e instanceof Error ? e.name : "";
  engine.health.last_error = /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name) && name !== "Error" ? name : "handler_failed";
  engine.health.last_error_at = new Date().toISOString();
}

/** Adds an engine and runs its setup with a bus scoped to it. A duplicate name is refused. */
export function register(engine: Engine): void {
  if (engines.has(engine.name)) throw new Error(`DUPLICATE_ENGINE: ${engine.name}`);
  engines.set(engine.name, engine);
  console.info(`Engine registered: ${engine.name}`);
  const owner = {
    enabled: () => engine.enabled,
    onOk: () => { engine.health.last_ok_at = new Date().toISOString(); },
    onError: (e: unknown) => recordError(engine, e),
  };
  const scoped: EngineBus = {
    subscribe: (event, handler) => bus.subscribe(event, handler, owner),
    emit: (event, payload) => bus.emit(event, payload),
  };
  engine.setup(scoped);
}

export const get = (name: string): Engine | undefined => engines.get(name);
export const all = (): Engine[] => [...engines.values()];

export function setEnabled(name: string, enabled: boolean): void {
  const e = engines.get(name);
  if (!e) throw new Error(`UNKNOWN_ENGINE: ${name}`);
  e.enabled = enabled;
}

export const status = (): EngineStatus[] =>
  all().map(({ name, description, version, enabled, health }) => ({ name, description, version, enabled, health: { ...health } }));

/** Tests only: forget every engine and handler. */
export function resetRegistry(): void {
  engines.clear();
  bus.clear();
}
