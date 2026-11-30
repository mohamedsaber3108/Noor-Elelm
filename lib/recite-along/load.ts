import type { CreateTilawa } from "./session";

/**
 * Loads createTilawa from @tilawa/core/web, lazily, only after the learner taps start.
 * PENDING: @tilawa/core 2.0.0 cannot be installed before 2026-12-07 18:13 UTC (the repo pnpm-workspace.yaml
 * minimumReleaseAge is 7 days). Until then this rejects, the panel shows the load message, and the flag stays off.
 * The PR adds the two exact pins and replaces this body with:
 *   const [{ createTilawa }] = await Promise.all([import("@tilawa/core/web"), import("onnxruntime-web/wasm")]);
 */
export const loadCreateTilawa = async (): Promise<CreateTilawa> => {
  throw Object.assign(new Error("Tilawa engine is not installed yet"), { name: "TilawaLoadError" });
};
