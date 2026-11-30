import { ExternalLink, Mic } from "lucide-react";

/**
 * Recite with Tilawa (owner request 2026-11-30, matrix F18): a link-out card on /quran.
 * Tilawa (https://tilawa.dev) is an outside preview tool that follows a recitation word by word on the device.
 * Link only: no iframe, no script, no package, no CSP change, and nothing about the learner is sent.
 * The link has no query string and rel noreferrer, so Tilawa does not even learn which page sent the visitor.
 * Embedding or deeper integration needs the Tilawa author's permission and a licence (owner decision, PRS.md).
 */
export const TILAWA_URL = "https://tilawa.dev";

/** Every limit the Tilawa page itself states, in plain Arabic. Kept as data so the test can check each one is shown. */
export const TILAWA_LIMITS_AR = [
  "نسخة معاينة: قد تفوتها بعض الأخطاء، وقد تنبّه أحيانًا على تلاوة صحيحة.",
  "لا تقيّم النطق ولا أحكام التجويد، فاعرض تلاوتك على معلّم متقن.",
  "بحسب Tilawa: تعمل على جهازك، ولا تُرفع تلاوتك إلى أي خادم.",
  "عند أول تشغيل تنزّل حتى ٧٠ ميغابايت مرة واحدة، فيُفضَّل اتصال واي فاي.",
  "تطلب إذن الميكروفون من متصفحك، ويمكنك رفضه أو سحبه متى شئت.",
  "تحتاج متصفحًا يدعم WebAssembly، وتعمل أسرع مع WebGPU إن توفر.",
  "أداة خارجية ليست جزءًا من نور العلم، ولا نرسل إليها أي بيانات عنك.",
] as const;

export const TILAWA_TEXT_EN =
  "Recite with Tilawa: an outside preview tool that follows your recitation word by word, on your device; Tilawa says no audio is uploaded. " +
  "It can miss mistakes or flag correct recitation, and it does not check pronunciation or tajweed. " +
  "The first start downloads up to 70 MB once, and it asks for microphone access. It needs a browser with WebAssembly; WebGPU is optional.";

export function TilawaCard() {
  return (
    <section className="tilawa-card" aria-labelledby="tilawa-title">
      <span className="tilawa-icon" aria-hidden="true"><Mic size={26} /></span>
      <div className="tilawa-body">
        <span className="eyebrow">تجربة خارجية · معاينة</span>
        <h2 id="tilawa-title">رتّل، ويتابعك <bdi lang="en" dir="ltr">Tilawa</bdi> كلمةً كلمة</h2>
        <p>أداة تستمع إلى تلاوتك وتتابع موضعك في الآية كلمةً بكلمة، لتعينك على المراجعة والحفظ.</p>
        <ul className="tilawa-limits" aria-label="قبل أن تبدأ">
          {TILAWA_LIMITS_AR.map((t) => <li key={t}>{t}</li>)}
        </ul>
        <p className="tilawa-en" lang="en" dir="ltr">{TILAWA_TEXT_EN}</p>
        <a className="btn-primary tilawa-open" href={TILAWA_URL} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          افتح <bdi lang="en" dir="ltr">Tilawa</bdi> في نافذة جديدة
          <ExternalLink size={17} aria-hidden="true" />
          <span className="tilawa-sr">، موقع خارجي</span>
        </a>
      </div>
    </section>
  );
}
