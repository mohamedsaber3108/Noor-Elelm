import { AYAH_COUNTS } from "./ayahs";
import { MODEL_PREFIX, TILAWA_ASSET_BASE } from "./config";

/** The part of @tilawa/core/web 2.0.0 this panel uses (README "Browser" and "Events"). Typed here so tests can fake it. */
export type Word = { surah: number; ayah: number; word: number };
export type TilawaEvent =
  | { type: "capabilities"; modelVersion: string; tier?: string; backend?: string }
  | { type: "position"; state: "acquiring" | "locked" | "ambiguous" | "lost"; observed: { word: Word; confidence: number }[]; expected?: Word }
  | { type: "checker"; id: string; state: "suspected" | "confirmed" | "resolved" | "uncertain"; errorClass: string; location: Word };
export interface TilawaSession { subscribe(cb: (e: TilawaEvent) => void): () => void }
export interface TilawaMic { stop(): Promise<void> }
export interface Tilawa {
  startMemorization(passage: { surah: number; fromAyah: number; toAyah: number }, policy?: unknown): TilawaSession;
  listen(session: TilawaSession): Promise<TilawaMic>;
  dispose(): void;
}
export type CreateOptions = { assetBase: string; tier: "auto"; onProgress: (p: { fraction: number }) => void; signal: AbortSignal };
export type CreateTilawa = (opts: CreateOptions) => Promise<Tilawa>;

/** Options passed to createTilawa. No "models" key: the default (v2) set is used, never "v1". */
export function createOptions(onProgress: (fraction: number) => void, signal: AbortSignal): CreateOptions {
  return { assetBase: TILAWA_ASSET_BASE, tier: "auto", onProgress: (p) => onProgress(p.fraction), signal };
}
export function passageFor(surah: number) {
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) throw new RangeError("surah");
  return { surah, fromAyah: 1, toAyah: AYAH_COUNTS[surah - 1] };
}

export const ERROR_AR: Record<string, string> = {
  wrong_word: "كلمة مختلفة",
  omitted_word: "كلمة ناقصة",
  added_word: "كلمة زائدة",
  skipped_passage: "تجاوز مقطع",
};
export type Mistake = { id: string; kind: string; at: Word };
export type ReciteState = { place: Word | null; following: boolean; mistakes: Mistake[]; modelOk: boolean | null };
export const initialState: ReciteState = { place: null, following: false, mistakes: [], modelOk: null };

/**
 * One event in, the next state out. Only confirmed mistakes are listed; a resolved one (self-correction) is removed;
 * suspected and uncertain ones are not shown. A model id that is not tilawa-v2 marks modelOk false (the panel stops).
 */
export function reduce(s: ReciteState, e: TilawaEvent): ReciteState {
  if (e.type === "capabilities") return { ...s, modelOk: typeof e.modelVersion === "string" && e.modelVersion.startsWith(MODEL_PREFIX) };
  if (e.type === "position") {
    const w = e.expected ?? e.observed[0]?.word ?? null;
    return { ...s, place: w ?? s.place, following: e.state === "locked" };
  }
  if (e.state === "confirmed" && !s.mistakes.some((m) => m.id === e.id)) return { ...s, mistakes: [...s.mistakes, { id: e.id, kind: e.errorClass, at: e.location }] };
  if (e.state === "resolved") return { ...s, mistakes: s.mistakes.filter((m) => m.id !== e.id) };
  return s;
}

const n = (x: number) => x.toLocaleString("ar-EG");
export const placeText = (w: Word | null) => (w ? "الآية " + n(w.ayah) + "، الكلمة " + n(w.word) : "ابدأ التلاوة من أول السورة");
export const mistakeText = (m: Mistake) => (ERROR_AR[m.kind] ?? "ملاحظة") + ": الآية " + n(m.at.ayah) + "، الكلمة " + n(m.at.word);

/** Why the panel cannot run, from a thrown error. MicrophoneError carries reason; load errors carry their class name. */
export function failureOf(err: unknown): "insecure" | "denied" | "unavailable" | "integrity" | "load" | "cancelled" {
  const e = err as { name?: string; reason?: string } | undefined;
  if (e?.name === "AbortError") return "cancelled";
  if (e?.reason === "insecure-context") return "insecure";
  if (e?.reason === "denied") return "denied";
  if (e?.reason === "unavailable") return "unavailable";
  if (e?.name === "ModelIntegrityError") return "integrity";
  return "load";
}
export const FAILURE_AR = {
  insecure: "تحتاج المتابعة اتصالًا آمنًا (https).",
  denied: "رُفض إذن الميكروفون. يمكنك السماح به من إعدادات المتصفح ثم المحاولة مرة أخرى.",
  unavailable: "لم نجد ميكروفونًا متاحًا على هذا الجهاز.",
  integrity: "لم يطابق ملف النموذج بصمته المتوقعة، فلم نستخدمه. حاول مرة أخرى لاحقًا.",
  load: "تعذر تحميل أداة المتابعة. حاول مرة أخرى.",
  cancelled: "أُلغي التنزيل.",
  model: "نموذج غير متوقع، فأوقفنا المتابعة.",
  unsupported: "متصفحك لا يدعم هذه الأداة. جرّب متصفحًا حديثًا.",
} as const;
