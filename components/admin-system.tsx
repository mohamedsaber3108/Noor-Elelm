"use client";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { AdminState } from "@/components/admin-state";
import type { Environment, SystemStatus } from "@/lib/system-status";

/** Admin system status (NOOR-ADM-05, matrix A14). Every value comes from /api/admin/system; an unknown value says so. */
const when = (iso: string) => new Date(iso).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
const fmt = (n: number) => n.toLocaleString("ar-EG");
export const ENV_AR: Record<Environment, string> = { production: "الإنتاج", staging: "اختبار", development: "تطوير", test: "اختبار آلي", preview: "معاينة", other: "بيئة أخرى" };
/** A sha or file name inside Arabic text: isolated and left to right, so it never reorders the sentence. */
const Code = ({ children }: { children: string }) => <bdi dir="ltr">{children}</bdi>;
/** A full sha does not fit a phone line: show the first 12 characters and keep the full value in the title and for screen readers. */
export const shortSha = (sha: string) => sha.slice(0, 12);
/** Hidden from sight, read by screen readers (title and aria-label on bdi are not read reliably). */
const SR_ONLY = { position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0 0 0 0)", clipPath: "inset(50%)", whiteSpace: "nowrap", border: 0 } as const;
const Sha = ({ sha }: { sha: string }) => <><bdi dir="ltr" title={sha} aria-hidden="true">{shortSha(sha)}</bdi><span style={SR_ONLY} dir="ltr">{sha}</span></>;
export const SYSTEM_TEXT = {
  title: "حالة النظام",
  lead: "قيم حقيقية تُقرأ الآن من قاعدة البيانات وبيئة التشغيل. القيمة غير المعروفة تظهر كذلك ولا تُخمَّن.",
  unknown: "غير معروف",
  noRevision: "هذا البناء لم يحمل رقم نسخة (يُكتب عند النشر على الخادم)",
  noMigrationsTable: "هذه القاعدة لم تُجهَّز بأمر الترحيل، فلا يُعرف ما طُبِّق",
  upToDate: "محدّثة",
  behind: "متأخرة عن هذه النسخة",
  ahead: "أحدث من هذه النسخة (بعد رجوع إلى نسخة سابقة)",
  on: "مفعّل",
  off: "متوقف",
  ci: "نتيجة آخر فحص آلي لا تُقرأ من هنا: تعمل خارج هذا الخادم. راجعها في طلب الدمج.",
} as const;

function Row({ label, value, note }: { label: string; value: ReactNode; note?: string | null }) {
  return <><dt>{label}</dt><dd>{value}{note ? <small> ({note})</small> : null}</dd></>;
}

export function AdminSystem() {
  const [data, setData] = useState<SystemStatus | null>(null), [state, setState] = useState<"loading" | "denied" | "ok" | "error">("loading");
  const load = () => {
    setState("loading");
    fetch("/api/admin/system", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 403 || r.status === 401) { setState("denied"); return; }
        if (!r.ok) throw Error();
        setData(await r.json() as SystemStatus); setState("ok");
      })
      .catch(() => { setData(null); setState("error"); });
  };
  useEffect(load, []);
  const T = SYSTEM_TEXT;
  const head = <div className="page-hero"><span className="eyebrow">الإدارة</span><h1>{T.title}</h1><p>{T.lead}</p></div>;
  if (state === "denied") return <main className="page-main"><AdminShell>{head}<AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Fsystem" /></AdminShell></main>;
  const m = data?.migrations;
  return <main className="page-main"><AdminShell>{head}
    {state === "loading" && <AdminState kind="loading" />}
    {state === "error" && <AdminState kind="error" onRetry={load} />}
    {state === "ok" && data && m && <>
      <p>وقت القراءة: {when(data.generated_at)} <button type="button" className="btn-outline" onClick={load}>تحديث</button></p>
      <section className="admin-card" aria-labelledby="sys-run"><h2 id="sys-run">التشغيل</h2><dl>
        <Row label="البيئة" value={ENV_AR[data.environment]} />
        <Row label="رقم النسخة" value={data.revision ? <Sha sha={data.revision} /> : T.unknown} note={data.revision ? null : T.noRevision} />
        <Row label="قاعدة البيانات" value="تعمل" note={"زمن الاستجابة تقريبًا " + fmt(data.database.ms_approx) + " ملّي ثانية"} />
        <Row label="سياسة أمان المحتوى" value={data.security.csp === "enforce" ? "مفروضة" : "للتقرير فقط"} />
        <Row label="الفحص الآلي" value={T.unknown} note={T.ci} />
      </dl></section>
      <section className="admin-card" aria-labelledby="sys-mig"><h2 id="sys-mig">ترحيلات قاعدة البيانات</h2><dl>
        <Row label="آخر ترحيل في هذه النسخة" value={<Code>{m.expected}</Code>} note={fmt(m.expected_count) + " ترحيلًا"} />
        <Row label="آخر ترحيل مطبَّق" value={m.applied_latest ? <Code>{m.applied_latest}</Code> : T.unknown} note={m.note === "NO_MIGRATIONS_TABLE" ? T.noMigrationsTable : m.applied_count === null ? null : fmt(m.applied_count) + " مطبَّقًا"} />
        <Row label="الحالة" value={m.state === "unknown" ? T.unknown : m.state === "up_to_date" ? T.upToDate : m.state === "ahead" ? T.ahead : T.behind} />
      </dl></section>
      <section className="admin-card" aria-labelledby="sys-flags"><h2 id="sys-flags">المفاتيح</h2><ul>
        {data.flags.map((f) => <li key={f.key}><code dir="ltr">{f.key}</code>: {f.on === null ? T.unknown : f.on ? T.on : T.off}{f.is_default ? " (القيمة الافتراضية)" : ""}</li>)}
      </ul></section>
      <section className="admin-card" aria-labelledby="sys-mod"><h2 id="sys-mod">الوحدات</h2><ul>
        {data.modules.map((x) => <li key={x.id}>{x.name}: {x.state === "on" ? T.on : x.state === "off" ? T.off : "معاينة"}</li>)}
      </ul></section>
    </>}
  </AdminShell></main>;
}
