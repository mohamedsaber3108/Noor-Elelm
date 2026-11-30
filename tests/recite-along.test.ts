import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MODEL_PREFIX, PINNED, TILAWA_ASSET_BASE, reciteAlongEnabled } from "@/lib/recite-along/config";
import { AYAH_COUNTS } from "@/lib/recite-along/ayahs";
import { FAILURE_AR, createOptions, failureOf, initialState, mistakeText, passageFor, placeText, reduce, type TilawaEvent } from "@/lib/recite-along/session";
import { LIMITS_AR, PRIVACY_AR } from "@/components/recite-along";

vi.mock("vinext/server/fetch-handler", () => ({ default: { fetch: async () => new Response("ok") } }));
vi.mock("../lib/connector-context", () => ({ runWithConnectorBinding: (_b: unknown, fn: () => unknown) => fn() }));
afterEach(() => vi.unstubAllEnvs());

// Recite along with Tilawa (matrix F18 C1): flag off by default, headers unchanged when off, v2 models only, numbers only.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
async function headers(env: Record<string, unknown>) {
  vi.stubEnv("DEV", false);
  const { default: worker } = await import("../worker/index");
  const res = await (worker as unknown as { fetch: (r: Request, e: unknown, c: unknown) => Promise<Response> }).fetch(new Request("https://site.test/quran/1"), env, { props: {} });
  return res.headers;
}
const w = (ayah: number, word: number) => ({ surah: 1, ayah, word });

describe("flag and headers", () => {
  it("is on only for true or 1", () => {
    for (const v of [undefined, "", "0", "false", "yes", "on"]) expect(reciteAlongEnabled({ RECITE_ALONG_ENABLED: v }), String(v)).toBe(false);
    for (const v of ["true", "1", " TRUE "]) expect(reciteAlongEnabled({ RECITE_ALONG_ENABLED: v })).toBe(true);
  });
  it("flag off: the headers are exactly the ones sent without the flag", async () => {
    const plain = await headers({});
    const off = await headers({ RECITE_ALONG_ENABLED: "false" });
    expect(off.get("content-security-policy-report-only")).toBe(plain.get("content-security-policy-report-only"));
    expect(off.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
    expect(off.get("content-security-policy-report-only")).not.toMatch(/tilawa|wasm-unsafe-eval|worker-src/);
  });
  it("flag on: wasm, blob worker, tilawa.dev downloads and the microphone for this origin only", async () => {
    const on = await headers({ RECITE_ALONG_ENABLED: "true" });
    const csp = on.get("content-security-policy-report-only")!;
    expect(csp).toContain("script-src \x27self\x27 \x27unsafe-inline\x27 \x27wasm-unsafe-eval\x27");
    expect(csp).toContain("connect-src \x27self\x27 https://tilawa.dev");
    expect(csp).toContain("worker-src \x27self\x27 blob:");
    expect(csp).toContain("frame-ancestors \x27self\x27");
    expect(csp.split(/[ ;]+/)).not.toContain("\x27unsafe-eval\x27"); // WebAssembly only, never JS eval
    expect(on.get("permissions-policy")).toBe("camera=(), microphone=(self), geolocation=()");
    expect(on.get("cross-origin-embedder-policy")).toBeNull();
  });
  it("the settings route tells the page whether the flag is on", () => {
    expect(read("app/api/settings/route.ts")).toContain("features: { reciteAlong: reciteAlongEnabled(env) }");
  });
});

describe("engine use (fake engine, no audio)", () => {
  it("loads from tilawa.dev/v2 with tier auto, and never passes a models option", () => {
    const opts = createOptions(() => {}, new AbortController().signal);
    expect(opts.assetBase).toBe("https://tilawa.dev/v2/");
    expect(TILAWA_ASSET_BASE).toBe("https://tilawa.dev/v2/");
    expect(opts.tier).toBe("auto");
    expect(Object.keys(opts).sort()).toEqual(["assetBase", "onProgress", "signal", "tier"]);
    for (const f of ["components/recite-along.tsx", "lib/recite-along/session.ts", "lib/recite-along/load.ts"]) expect(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), f).not.toMatch(/models\s*:|\x22v1\x22|\x27v1\x27/);
  });
  it("a model id that is not tilawa-v2 stops the session", () => {
    expect(MODEL_PREFIX).toBe("tilawa-v2");
    expect(reduce(initialState, { type: "capabilities", modelVersion: "tilawa-v2-full-c16-l128-int8@1" }).modelOk).toBe(true);
    for (const id of ["spliced-clean@1-int8", "a0w-ep1-a0.5", ""]) expect(reduce(initialState, { type: "capabilities", modelVersion: id }).modelOk, id).toBe(false);
  });
  it("follows the place and lists only confirmed mistakes; a self-correction removes one", () => {
    const events: TilawaEvent[] = [
      { type: "position", state: "acquiring", observed: [{ word: w(1, 1), confidence: 0.4 }] },
      { type: "position", state: "locked", observed: [{ word: w(2, 3), confidence: 0.9 }], expected: w(2, 2) },
      { type: "checker", id: "a", state: "suspected", errorClass: "wrong_word", location: w(2, 2) },
      { type: "checker", id: "a", state: "confirmed", errorClass: "wrong_word", location: w(2, 2) },
      { type: "checker", id: "a", state: "confirmed", errorClass: "wrong_word", location: w(2, 2) },
      { type: "checker", id: "b", state: "confirmed", errorClass: "omitted_word", location: w(3, 1) },
      { type: "checker", id: "c", state: "uncertain", errorClass: "added_word", location: w(3, 4) },
      { type: "checker", id: "b", state: "resolved", errorClass: "omitted_word", location: w(3, 1) },
    ];
    const s = events.reduce(reduce, initialState);
    expect(s.place).toEqual(w(2, 2));
    expect(s.following).toBe(true);
    expect(s.mistakes.map((m) => m.id)).toEqual(["a"]);
    expect(mistakeText(s.mistakes[0])).toBe("كلمة مختلفة: الآية ٢، الكلمة ٢");
    expect(placeText(s.place)).toBe("الآية ٢، الكلمة ٢");
  });
  it("declares the whole surah as the passage (Hafs counts, 6236 ayahs)", () => {
    expect(AYAH_COUNTS.length).toBe(114);
    expect(AYAH_COUNTS.reduce((a, b) => a + b, 0)).toBe(6236);
    expect(passageFor(1)).toEqual({ surah: 1, fromAyah: 1, toAyah: 7 });
    expect(passageFor(2).toAyah).toBe(286);
    expect(passageFor(108).toAyah).toBe(3);
    for (const bad of [0, 115, 1.5, NaN]) expect(() => passageFor(bad)).toThrow();
  });
  it("names every failure in Arabic: insecure context, denied, no microphone, checksum, load, cancel", () => {
    expect(failureOf({ name: "MicrophoneError", reason: "insecure-context" })).toBe("insecure");
    expect(failureOf({ name: "MicrophoneError", reason: "denied" })).toBe("denied");
    expect(failureOf({ name: "MicrophoneError", reason: "unavailable" })).toBe("unavailable");
    expect(failureOf({ name: "ModelIntegrityError" })).toBe("integrity");
    expect(failureOf({ name: "TilawaLoadError" })).toBe("load");
    expect(failureOf({ name: "AbortError" })).toBe("cancelled");
    for (const v of Object.values(FAILURE_AR)) expect(v).toMatch(/[\u0600-\u06FF]/);
  });
});

describe("panel", () => {
  const c = read("components/recite-along.tsx");
  it("privacy text names the real source, and the limits are stated", () => {
    expect(PRIVACY_AR).toContain("tilawa.dev");
    expect(PRIVACY_AR).toContain("لا نسجّل صوتك");
    for (const t of ["معاينة", "التجويد", "الحدر", "الأطفال"]) expect(LIMITS_AR).toContain(t);
  });
  it("renders nothing with the flag off, and stores or sends nothing", () => {
    expect(c).toContain("if (!on) return null;");
    expect(c).toMatch(/useState<boolean>\(enabled \?\? false\)/);
    expect(c).not.toMatch(/localStorage|sessionStorage|indexedDB|MediaRecorder|sendBeacon/);
    expect([...c.matchAll(/fetch\(\x22([^\x22]+)/g)].map((m) => m[1])).toEqual(["/api/settings"]);
  });
  it("loads the engine only after a tap: no static @tilawa or onnxruntime import anywhere", () => {
    for (const f of ["components/recite-along.tsx", "lib/recite-along/session.ts", "components/experience.tsx", "worker/index.ts"]) expect(read(f), f).not.toMatch(/from \x22(@tilawa|onnxruntime)/);
    expect(c).toContain("const create = await load();");
  });
  it("stops the microphone and releases the engine on stop, on tab hide and on leaving the page", () => {
    expect(c).toContain("await r.mic?.stop();");
    expect(c).toContain("r.tilawa?.dispose();");
    expect(c).toContain("visibilitychange");
    expect(c).toMatch(/return \(\) => \{ document\.removeEventListener\(\x22visibilitychange\x22, hide\); void stop\(\); \}/);
  });
  it("is an RTL landmark with a polite live region, shown on /quran/[1-114] only", () => {
    expect(c).toContain("<aside className=\x22recite-along\x22 aria-labelledby=\x22recite-title\x22>");
    expect(c).toContain("aria-live=\x22polite\x22");
    const e = read("components/experience.tsx");
    expect(e).toContain("parts[0]===\x27quran\x27&&Number.isInteger(Number(parts[1]))&&Number(parts[1])>=1&&Number(parts[1])<=114&&<ReciteAlong surah={Number(parts[1])}/>");
  });
  it("pins are exact versions", () => {
    expect(PINNED).toEqual({ "@tilawa/core": "2.0.0", "onnxruntime-web": "1.30.0" });
    expect(read("lib/recite-along/load.ts")).toContain("minimumReleaseAge");
  });
  it("styles use theme variables and stop moving under reduced motion", () => {
    const css = read("app/styles/recite-along.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.recite-place\.is-locked \{ transition: none; \}/);
  });
});
