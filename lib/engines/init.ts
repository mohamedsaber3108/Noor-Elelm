import { createContentEngine } from "./content";
import { createPermissionsEngine } from "./permissions";
import { register } from "./registry";

let done = false;

/** Registers the built-in engines once per instance. Safe to call on every request. */
export function initEngines(): void {
  if (done) return;
  done = true;
  register(createContentEngine());
  register(createPermissionsEngine());
}

/** Tests only. */
export function resetInit(): void { done = false; }
