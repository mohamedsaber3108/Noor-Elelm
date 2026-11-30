/**
 * Recite along with Tilawa (matrix F18, step C1). Rulings (chat-3, default taken, owner may change): numbers only, no Quran
 * text; assets from tilawa.dev behind the flag (H1); RECITE_ALONG_ENABLED off in production until the owner tries it.
 * Design: .usam-ops/plan/TILAWA_DESIGN.md. Dependency review: .usam-ops/plan/TILAWA_DEPS.md.
 */
export const TILAWA_ORIGIN = "https://tilawa.dev";
/** Where the SDK loads the v2 models, the reference and the onnxruntime-web wasm from (H1). */
export const TILAWA_ASSET_BASE = TILAWA_ORIGIN + "/v2/";
/** Only the v2 models (CC BY 4.0). The 0.x NPL-1.2 models and the 1.0 set are never loaded. */
export const MODEL_PREFIX = "tilawa-v2";
export const PINNED = { "@tilawa/core": "2.0.0", "onnxruntime-web": "1.30.0" } as const;
/** First-start download per tier, from the Tilawa README (MB). */
export const MODEL_MB = { full: 68, lite: 25 } as const;

/** The flag is an env var, not a database setting: it also decides the security headers. On only for "true" or "1". */
export function reciteAlongEnabled(env: unknown): boolean {
  const v = String((env as Record<string, unknown> | undefined)?.RECITE_ALONG_ENABLED ?? "").trim().toLowerCase();
  return v === "true" || v === "1";
}
