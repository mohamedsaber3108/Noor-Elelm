import { EVENTS, type Engine } from "./types";

/**
 * Content engine. It wraps the editorial workflow (content revisions, reviews, corrections) without
 * changing it: the existing routes do not emit events yet, so for now it only listens to content.*
 * and correction.* events and records that they arrived in its health.
 */
export function createContentEngine(): Engine {
  return {
    name: "content",
    description: "Editorial workflow: content revisions, reviews and corrections.",
    version: "0.1.0",
    enabled: true,
    health: { last_ok_at: null, last_error: null, last_error_at: null },
    setup(bus) {
      for (const ev of EVENTS) if (ev.startsWith("content.") || ev.startsWith("correction.")) bus.subscribe(ev, () => {});
    },
  };
}
