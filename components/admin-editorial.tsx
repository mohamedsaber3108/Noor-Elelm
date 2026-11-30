"use client";
import { useEffect, useState } from 'react';
import Link from '@/components/full-page-link';
import { AdminShell } from '@/components/admin-shell';
import { AdminState, AdminStatsTable } from '@/components/admin-state';

type Data = {
  content: { byStatus: { status: string; count: number }[]; imported: number; available: number };
  reviews: { byDecision: { decision: string; total: number; last7Days: number; last30Days: number }[]; reviewedItems: number };
  corrections: { total: number; last7Days: number; oldestAgeDays: number | null; statusField: boolean };
  infographics: { queue: number; withDecision: number };
  publication: { enabled: boolean; released: number };
};

const DEC: Record<string, string> = { APPROVE: 'موافقة', REJECT: 'رفض', REQUEST_CHANGES: 'طلب تعديل' };
const STATUS_AR: Record<string, string> = { IMPORTED: 'مستورد', NEEDS_SOURCE: 'يحتاج مصدرًا', DRAFT: 'مسودة' };
const statusAr = (x: string) => STATUS_AR[x] ?? 'حالة أخرى: ' + x;
const fmt = (n: number) => n.toLocaleString('ar-EG');

function Both({ ar }: { ar: string }) {
  return <span lang="ar" dir="rtl">{ar}</span>;
}

function Card({ href, ar, value }: { href?: string; ar: string; value: number | string }) {
  const body = <><span><Both ar={ar} /></span><strong>{typeof value === 'number' ? fmt(value) : value}</strong></>;
  return <div>{href ? <Link href={href}>{body}</Link> : body}</div>;
}

/** CSV export (NOOR-ADM-07, matrix A16): same numbers as this page, audited on the server before the file is sent. */
export const EXPORT_TEXT = { button: "تنزيل التقرير (CSV)", busy: "جارٍ التحضير…", failed: "تعذر تنزيل التقرير. حاول مرة أخرى.", denied: "ليست لديك صلاحية لتنزيل التقرير." } as const;
function ExportButton() {
  const [state, setState] = useState<"idle" | "busy" | "failed" | "denied">("idle");
  const run = async () => {
    setState("busy");
    try {
      const r = await fetch("/api/admin/editorial/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (r.status === 401 || r.status === 403) { setState("denied"); return; }
      if (!r.ok) throw Error();
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "noor-editorial.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState("idle");
    } catch { setState("failed"); }
  };
  return <p>
    <button type="button" className="btn-outline" onClick={run} disabled={state === "busy"} aria-busy={state === "busy"}>{state === "busy" ? EXPORT_TEXT.busy : EXPORT_TEXT.button}</button>
    {state === "failed" && <span role="alert"> {EXPORT_TEXT.failed}</span>}
    {state === "denied" && <span role="alert"> {EXPORT_TEXT.denied}</span>}
  </p>;
}

export function AdminEditorial() {
  const [data, setData] = useState<Data | null>(null), [state, setState] = useState<'loading' | 'denied' | 'ok' | 'error'>('loading');
  useEffect(() => {
    fetch('/api/admin/editorial', { cache: 'no-store' })
      .then(async r => {
        if (r.status === 403 || r.status === 401) { setState('denied'); return; }
        if (!r.ok) throw Error();
        setData(await r.json() as Data); setState('ok');
      })
      .catch(() => setState('error'));
  }, []);

  const head = <div className="page-hero"><span className="eyebrow">الإدارة</span><h1><Both ar="لوحة التحرير" /></h1>
    <p><Both ar="أرقام حقيقية من قاعدة البيانات. لا يُنشر شيء تلقائيًا: النشر غير مفعّل." /></p></div>;

  if (state === 'denied') return <main className="page-main"><AdminShell>{head}<AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Feditorial" /></AdminShell></main>;
  return <main className="page-main"><AdminShell>{head}
    {state === 'loading' && <AdminState kind="loading" />}
    {state === 'error' && <AdminState kind="error" onRetry={() => location.reload()} />}
    {data && <>
      <ExportButton />
      <AdminStatsTable caption="أرقام لوحة التحرير" rows={[
        ['مسودات مستوردة', data.content.imported], ['متاح في الأرشيف', data.content.available], ['منشور', data.publication.released],
        ...data.content.byStatus.map((s): [string, number] => ['الحالة: ' + statusAr(s.status), s.count]),
        ['بلاغات التصحيح', data.corrections.total], ['بلاغات آخر ٧ أيام', data.corrections.last7Days], ['عمر أقدم بلاغ بالأيام', data.corrections.oldestAgeDays],
        ['في طابور الإنفوجرافيك', data.infographics.queue], ['لها قرار مراجعة', data.infographics.withDecision], ['مواد لها قرار واحد على الأقل', data.reviews.reviewedItems],
      ]} />
      <section aria-labelledby="ed-content"><h2 id="ed-content"><Both ar="المحتوى" /></h2>
        <div className="admin-stats">
          <Card href="/admin" ar="مسودات مستوردة" value={data.content.imported} />
          <Card ar="متاح في الأرشيف" value={data.content.available} />
          {data.content.byStatus.map(s => <Card key={s.status} href="/admin" ar={'الحالة: ' + statusAr(s.status)} value={s.count} />)}
          <Card ar="منشور" value={data.publication.released} />
        </div></section>
      <section aria-labelledby="ed-reviews"><h2 id="ed-reviews"><Both ar="قرارات المراجعة" /></h2>
        <div className="admin-table-wrap"><table className="admin-table">
          <caption><Both ar="عدد القرارات حسب النوع" /></caption>
          <thead><tr><th scope="col"><Both ar="القرار" /></th><th scope="col"><Both ar="٧ أيام" /></th><th scope="col"><Both ar="٣٠ يومًا" /></th><th scope="col"><Both ar="الكل" /></th></tr></thead>
          <tbody>{data.reviews.byDecision.map(d => <tr key={d.decision}><th scope="row"><Both ar={DEC[d.decision] ?? 'قرار آخر'} /></th><td>{fmt(d.last7Days)}</td><td>{fmt(d.last30Days)}</td><td>{fmt(d.total)}</td></tr>)}</tbody>
        </table></div>
        <div className="admin-stats"><Card href="/admin" ar="مواد لها قرار واحد على الأقل" value={data.reviews.reviewedItems} /></div></section>
      <section aria-labelledby="ed-corr"><h2 id="ed-corr"><Both ar="بلاغات التصحيح" /></h2>
        <div className="admin-stats">
          <Card href="/admin/corrections" ar="الكل" value={data.corrections.total} />
          <Card href="/admin/corrections" ar="آخر ٧ أيام" value={data.corrections.last7Days} />
          <Card href="/admin/corrections" ar="عمر أقدم بلاغ (أيام)" value={data.corrections.oldestAgeDays ?? '—'} />
        </div>
        {!data.corrections.statusField && <p><Both ar="لا يوجد حقل حالة للبلاغات بعد، فلا يمكن عدّ ما لم يُرد عليه." /></p>}</section>
      <section aria-labelledby="ed-info"><h2 id="ed-info"><Both ar="طابور الإنفوجرافيك" /></h2>
        <div className="admin-stats">
          <Card href="/admin/infographics" ar="في الطابور" value={data.infographics.queue} />
          <Card href="/admin/infographics" ar="لها قرار مراجعة" value={data.infographics.withDecision} />
        </div></section>
    </>}
  </AdminShell></main>;
}
