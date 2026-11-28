import { createContentEngine } from "./content";
import { createPermissionsEngine } from "./permissions";
import { recordError, register } from "./registry";
import type { Engine } from "./types";

let done = false;

/**
 * Registers the built-in engines once per instance. Safe to call on every request.
 * One engine that throws while registering does not stop the others; the failure goes in its health
 * (short code only) and the full error in the server log. The flag is set only after every engine was tried.
 */
export function initEngines(): void {
  if (done) return;
  for (const create of [createContentEngine, createPermissionsEngine]) {
    let engine: Engine | undefined;
    try {
      engine = create();
      register(engine);
    } catch (e) {
      console.error(`engine failed to register: ${engine?.name ?? "unknown"}`, e);
      if (engine) recordError(engine, e);
    }
  }
  done = true;
}

/** Tests only. */
export function resetInit(): void { done = false; }
