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
    </>}
  </AdminShell></main>;
}
