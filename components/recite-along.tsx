"use client";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import "@/app/styles/recite-along.css";
import { MODEL_MB, TILAWA_ORIGIN } from "@/lib/recite-along/config";
import { loadCreateTilawa } from "@/lib/recite-along/load";
import { FAILURE_AR, createOptions, failureOf, initialState, mistakeText, passageFor, placeText, reduce, type CreateTilawa, type Tilawa, type TilawaMic } from "@/lib/recite-along/session";

/** Privacy text shown before the first start. Under H1 the source is tilawa.dev. */
export const PRIVACY_AR = "تعمل المتابعة على جهازك. لا نسجّل صوتك ولا نرسله إلى نور العلم ولا إلى أي جهة أخرى. عند أول تشغيل ينزّل متصفحك ملفات النموذج (نحو " +
  MODEL_MB.lite.toLocaleString("ar-EG") + " أو " + MODEL_MB.full.toLocaleString("ar-EG") + " ميغابايت) مرة واحدة من tilawa.dev، ثم تُحفظ في جهازك. يمكنك حذفها من إعدادات المتصفح.";
export const LIMITS_AR = "نسخة معاينة بحسب Tilawa: قد تفوتها أخطاء أو تنبّه على تلاوة صحيحة، ولا تقيّم النطق ولا أحكام التجويد، ولا تدعم الحدر السريع ولا أصوات الأطفال بعد.";
type Phase = "idle" | "loading" | "listening" | "error";
type Failure = keyof typeof FAILURE_AR;

/** Recite-along panel for /quran/[n] (matrix F18 C1). Renders nothing unless RECITE_ALONG_ENABLED is on (GET /api/settings). */
export function ReciteAlong({ surah, load = loadCreateTilawa, enabled }: { surah: number; load?: () => Promise<CreateTilawa>; enabled?: boolean }) {
  const [on, setOn] = useState<boolean>(enabled ?? false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [progress, setProgress] = useState(0);
  const [state, dispatch] = useReducer(reduce, initialState);
  const [spoken, setSpoken] = useState("");
  const run = useRef<{ tilawa?: Tilawa; mic?: TilawaMic; abort?: AbortController; unsub?: () => void }>({});

  useEffect(() => {
    if (enabled !== undefined) return;
    fetch("/api/settings").then((r) => r.json()).then((j) => setOn(j?.features?.reciteAlong === true)).catch(() => setOn(false));
  }, [enabled]);

  const stop = useCallback(async () => {
    const r = run.current;
    run.current = {};
    r.abort?.abort();
    r.unsub?.();
    try { await r.mic?.stop(); } catch { /* the tracks are already gone */ }
    r.tilawa?.dispose();
  }, []);
  const fail = useCallback((f: Failure) => { void stop(); setFailure(f); setPhase("error"); }, [stop]);

  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") void stop().then(() => setPhase("idle")); };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); void stop(); };
  }, [stop]);

  // Screen readers hear the place at most once a second.
  useEffect(() => { const t = setTimeout(() => setSpoken(placeText(state.place)), 1000); return () => clearTimeout(t); }, [state.place]);
  useEffect(() => { if (state.modelOk === false) fail("model"); }, [state.modelOk, fail]);

  async function start() {
    if (typeof WebAssembly === "undefined") return fail("unsupported");
    setFailure(null); setProgress(0); setPhase("loading");
    const abort = new AbortController();
    run.current = { abort };
    try {
      const create = await load();
      const tilawa = await create(createOptions(setProgress, abort.signal));
      run.current.tilawa = tilawa;
      const session = tilawa.startMemorization(passageFor(surah), { confirm: { after: "next-word" } });
      run.current.unsub = session.subscribe(dispatch);
      run.current.mic = await tilawa.listen(session);
      setPhase("listening");
    } catch (e) { fail(failureOf(e)); }
  }

  if (!on) return null;
  return (
    <aside className="recite-along" aria-labelledby="recite-title">
      <h2 id="recite-title"><Mic size={22} aria-hidden="true" /> التلاوة مع المتابعة</h2>
      <p className="recite-limits">{LIMITS_AR}</p>
      {phase === "idle" || phase === "error" ? (
        <>
          <p className="recite-privacy">{PRIVACY_AR}</p>
          <button type="button" className="btn-primary" onClick={start}>ابدأ التلاوة مع المتابعة</button>
          {failure && <p role="alert" className="recite-error">{FAILURE_AR[failure]}</p>}
        </>
      ) : phase === "loading" ? (
        <>
          <label className="recite-progress">جارٍ تنزيل أداة المتابعة <progress max={1} value={progress} /></label>
          <button type="button" className="btn-outline" onClick={() => { void stop(); setPhase("idle"); }}>إلغاء</button>
        </>
      ) : (
        <>
          <p className={"recite-place" + (state.following ? " is-locked" : "")} aria-hidden="true">{placeText(state.place)}</p>
          <p className="recite-sr" aria-live="polite">{spoken}</p>
          {state.mistakes.length > 0 && <ul className="recite-mistakes" aria-label="ملاحظات المتابعة">{state.mistakes.map((m) => <li key={m.id}>{mistakeText(m)}</li>)}</ul>}
          <button type="button" className="btn-outline" onClick={() => { void stop(); setPhase("idle"); }}><Square size={16} aria-hidden="true" /> إيقاف</button>
        </>
      )}
      <details className="recite-credits">
        <summary>شكر وإسناد</summary>
        <p>أداة المتابعة <bdi>Tilawa</bdi> (<bdi>@tilawa/core</bdi>، رخصة MIT) من <a href={TILAWA_ORIGIN} target="_blank" rel="noopener noreferrer">tilawa.dev</a>، وتعمل بـ <bdi>ONNX Runtime</bdi> (رخصة MIT). نماذجها الإصدار الثاني برخصة <bdi>CC BY 4.0</bdi>، ودُرّبت على بيانات منها <bdi>tarteel-ai/tlog</bdi> (Tarteel، CC BY 4.0) وغيرها كما في ملف <bdi>NOTICE.md</bdi> للمشروع. مرجع النص من <a href="https://tanzil.net" target="_blank" rel="noopener noreferrer">Tanzil</a>.</p>
      </details>
    </aside>
  );
}
