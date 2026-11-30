import { TILAWA_ORIGIN } from "./config";

/**
 * Security headers while the recite-along flag is ON. With the flag off the worker sends its headers unchanged.
 * - script-src gains wasm-unsafe-eval: onnxruntime-web compiles WebAssembly. It allows WebAssembly only, not JS eval.
 * - worker-src self blob: the runtime may start a blob worker for its wasm.
 * - connect-src gains tilawa.dev: model, reference and wasm downloads (H1).
 * - microphone=(self) in Permissions-Policy; camera and geolocation stay off. No COOP or COEP (single-threaded wasm).
 */
export function reciteAlongCsp(base: string): string {
  const parts = base.split("; ").map((d) => {
    if (d.startsWith("script-src ")) return d + " 'wasm-unsafe-eval'";
    if (d.startsWith("connect-src ")) return d + " " + TILAWA_ORIGIN;
    return d;
  });
  if (!parts.some((d) => d.startsWith("worker-src "))) parts.push("worker-src 'self' blob:");
  return parts.join("; ");
}
export const PERMISSIONS_OFF = "camera=(), microphone=(), geolocation=()";
export const PERMISSIONS_RECITE = "camera=(), microphone=(self), geolocation=()";
