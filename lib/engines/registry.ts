import { bus } from "./bus";
import type { Engine, EngineBus, EngineStatus } from "./types";

const engines = new Map<string, Engine>();

/** Adds an engine and runs its setup with a bus scoped to it. A duplicate name is refused. */
export function register(engine: Engine): void {
  if (engines.has(engine.name)) throw new Error(`DUPLICATE_ENGINE: ${engine.name}`);
  engines.set(engine.name, engine);
  const owner = {
    enabled: () => engine.enabled,
    onOk: () => { engine.health.last_ok_at = new Date().toISOString(); },
    onError: (e: unknown) => { engine.health.last_error = e instanceof Error ? e.message : String(e); },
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
