"use client";
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { AdminState, AdminStatsTable } from '@/components/admin-state';
import type { Kpi, KpiReport } from '@/lib/learner-kpis';

const fmt = (n: number) => n.toLocaleString('ar-EG');
const show = (k: Kpi, v: number | null) => v === null ? '—' : fmt(v) + (k.unit === 'percent' ? '٪' : '');
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

/** Simple SVG bar. Width follows the value against the larger of the two periods. The number is always written next to it. */
function Bar({ value, max }: { value: number | null; max: number }) {
  const w = value === null || max <= 0 ? 0 : Math.max(2, Math.round((value / max) * 100));
  return <svg role="img" aria-label={value === null ? 'لا قيمة' : fmt(value)} width="100%" height="10" viewBox="0 0 100 10" preserveAspectRatio="none" style={{ display: 'block', maxWidth: 240 }}>
    <rect x="0" y="0" width="100" height="10" rx="3" fill="currentColor" opacity="0.12" />
    {value !== null && <rect x="0" y="0" width={w} height="10" rx="3" fill="currentColor" />}
  </svg>;
}

function KpiCard({ k }: { k: Kpi }) {
  return <section className="admin-card" aria-labelledby={'kpi-' + k.id} style={{ marginBlock: 16 }}>
    <h2 id={'kpi-' + k.id}>{k.label}</h2>
    {k.available ? (() => {
      const max = Math.max(0, ...k.periods.map(p => p.value ?? 0));
      return <ul style={{ listStyle: 'none', padding: 0 }}>{k.periods.map(p => <li key={p.days} style={{ marginBlock: 8 }}>
        <span>{p.label}: </span><strong>{show(k, p.value)}</strong>
        <Bar value={p.value} max={k.unit === 'percent' ? 100 : max} />
        {p.note && <small> {p.note}</small>}
      </li>)}</ul>;
    })() : <p role="note"><strong>غير متاح.</strong> {k.reason}</p>}
    <dl>
      <dt>التعريف</dt><dd>{k.definition}</dd>
      <dt>الفترة</dt><dd>{k.available ? k.periods.map(p => p.label).join('، ') : 'غير متاحة'}</dd>
      <dt>وقت تنفيذ الاستعلام</dt><dd>{when(k.updatedAt)}</dd>
      <dt>المصدر</dt><dd>{k.source}</dd>
    </dl>
  </section>;
}

const EVENT_LABEL: Record<string, string> = { QUIZ_ANSWERED: 'إجابة سؤال', LESSON_COMPLETED: 'درس مكتمل', BOOKMARK_ADDED: 'إضافة إلى المفضلة', CORRECTION_SENT: 'بلاغ تصحيح' };
type EventsReport = { days: number; minGroup: number; counts: { name: string; day: string; version: string; count: number }[]; hiddenGroups: number };

/** Server-side event counts (S03). Counts only; groups under the minimum are hidden. Empty while events.enabled is off. */
function EventsBlock() {
  const [d, setD] = useState<EventsReport | null>(null), [bad, setBad] = useState(false);
  useEffect(() => {
    fetch('/api/admin/events?days=30', { cache: 'no-store' })
      .then(async r => { if (!r.ok) throw Error(); setD(await r.json() as EventsReport); })
      .catch(() => setBad(true));
  }, []);
  if (bad) return <section className="admin-card" aria-labelledby="events-h" style={{ marginBlock: 16 }}><h2 id="events-h">أحداث الاستخدام</h2><p role="note">تعذّر تحميل أعداد الأحداث.</p></section>;
  if (!d) return null;
  return <section className="admin-card" aria-labelledby="events-h" style={{ marginBlock: 16 }}>
    <h2 id="events-h">أحداث الاستخدام (آخر ٣٠ يومًا)</h2>
    <p>أعداد فقط، بلا أسماء أو بيانات شخصية. المجموعات الأقل من {fmt(d.minGroup)} لا تظهر{d.hiddenGroups > 0 ? ' (' + fmt(d.hiddenGroups) + ' مجموعة مخفية)' : ''}.</p>
    {d.counts.length === 0 ? <p role="note">{d.hiddenGroups > 0 ? 'كل المجموعات أقل من الحد الأدنى فلا تُعرض.' : 'لا أعداد لعرضها. التسجيل متوقف حتى يفعّله المدير من الإعدادات.'}</p>
      : <AdminStatsTable caption="أحداث الاستخدام" rows={d.counts.map((c): [string, number | string | null] => [(EVENT_LABEL[c.name] ?? c.name) + ' - ' + c.day + ' - ' + c.version, fmt(c.count)])} />}
  </section>;
}

export function AdminKpis() {
  const [data, setData] = useState<KpiReport | null>(null), [state, setState] = useState<'loading' | 'denied' | 'ok' | 'error'>('loading');
  const load = () => {
    setState('loading');
    fetch('/api/admin/kpis', { cache: 'no-store' })
      .then(async r => {
        if (r.status === 403 || r.status === 401) { setState('denied'); return; }
        if (!r.ok) throw Error();
        setData(await r.json() as KpiReport); setState('ok');
      })
      .catch(() => { setData(null); setState('error'); });
  };
  useEffect(load, []);

  const head = <div className="page-hero"><span className="eyebrow">الإدارة</span><h1>مؤشرات المتعلمين</h1>
    <p>أرقام حقيقية من قاعدة البيانات. لكل رقم تعريفه وفترته ومصدره.</p></div>;

  if (state === 'denied') return <main className="page-main"><AdminShell>{head}<AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Fkpis" /></AdminShell></main>;
  return <main className="page-main"><AdminShell>{head}
    {state === 'loading' && <AdminState kind="loading" />}
    {state === 'error' && <AdminState kind="error" onRetry={load} />}
    {state === 'ok' && data && <>
      <p>وقت تنفيذ الاستعلام: {when(data.updatedAt)}</p>
      <AdminStatsTable caption="مؤشرات المتعلمين" rows={data.kpis.flatMap((k): [string, number | string | null][] =>
        k.available ? k.periods.map((p): [string, string | null] => [k.label + ' - ' + p.label, p.value === null ? (p.note ?? null) : show(k, p.value)]) : [[k.label, 'غير متاح']])} />
      {data.kpis.map(k => <KpiCard key={k.id} k={k} />)}
      <EventsBlock />
    </>}
  </AdminShell></main>;
}
