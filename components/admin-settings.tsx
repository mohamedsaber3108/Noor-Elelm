"use client";
import { useCallback, useEffect, useState } from 'react';
import Link from '@/components/full-page-link';
import { AdminShell } from '@/components/admin-shell';
import { AdminState } from '@/components/admin-state';

type S = { key: string; value: boolean | string; default: boolean | string; updatedAt: number | null; updatedBy: string | null };
type M = { id: string; nameAr: string; nameEn: string; path: string; roles: string[]; healthy: boolean; state: 'on' | 'off' | 'preview' };
type Data = { settings: S[]; modules: M[] };

const L: Record<string, string> = {
  'feature.game_enabled': 'اللعبة مفعّلة',
  'feature.corrections_enabled': 'استقبال بلاغات التصحيح مفعّل',
  'admin.ai_enabled': 'المساعد الذكي للإدارة مفعّل (أدوات القراءة فقط)',
  'points.first_correct': 'نقاط أول إجابة صحيحة عن كل سؤال (النقاط ليست مالًا؛ ٠ يوقف منح نقاط جديدة)',
  'events.enabled': 'تسجيل أحداث الاستخدام على الخادم (أعداد فقط، بلا بيانات شخصية؛ لا تُفعَّل قبل نشر نص الخصوصية)',
  'events.retention_days': 'مدة حفظ الأحداث بالأيام',
  'site.pricing_note_ar': 'نص صفحة الأسعار (عربي)',
  'site.pricing_note_en': 'نص صفحة الأسعار (إنجليزي)',
  'site.free_tier_note_ar': 'سطر الخطة المجانية في صفحة الأسعار (كلمات فقط، بلا أرقام أو أسعار)',
  'site.registration_note_ar': 'إشعار إغلاق التسجيل (عربي)',
  'site.registration_note_en': 'إشعار إغلاق التسجيل (إنجليزي)',
};
/** Same list as POINTS_CHOICES in lib/settings.ts (a test keeps them equal); lib/settings is server code, so not imported here. */
const POINTS_UI = ['0', '1', '2', '3', '5'];
/** Same list as EVENT_RETENTION_CHOICES in lib/settings.ts (a test keeps them equal). */
const RETENTION_UI = ['30', '60', '90'];
const STATE: Record<string, string> = { on: 'يعمل', off: 'متوقف', preview: 'تجريبي' };
const ROLE: Record<string, string> = { reviewer: 'مراجع', admin: 'مدير' };
const ERR: Record<string, string> = {
  INVALID_VALUE: 'القيمة غير صالحة. النص العادي فقط، حتى ٥٠٠ حرف، بلا وسوم. وسطر الخطة المجانية بلا أرقام.',
  INVALID_INPUT: 'اكتب سببًا من ١٠ إلى ٣٠٠ حرف.',
  AUDIT_UNAVAILABLE: 'تعذر كتابة سجل التدقيق. لم يتغير شيء.',
  BAD_ORIGIN: 'تعذر التحقق من مصدر الطلب. أعد تحميل الصفحة.',
};

export function AdminSettings() {
  const [data, setData] = useState<Data | null>(null), [state, setState] = useState<'loading' | 'denied' | 'ok' | 'error'>('loading');
  const [draft, setDraft] = useState<Record<string, boolean | string>>({}), [reason, setReason] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; ar: string } | null>(null), [busy, setBusy] = useState(false);

  // keepDraft: refresh only the server values (module list, stored values), never the person's unsaved edits.
  const load = useCallback(async (keepDraft = false) => {
    try {
      const r = await fetch('/api/admin/settings', { cache: 'no-store' });
      if (r.status === 403 || r.status === 401) { setState('denied'); return; }
      if (!r.ok) throw Error();
      const d = await r.json() as Data;
      setData(d);
      if (!keepDraft) setDraft(Object.fromEntries(d.settings.map(s => [s.key, s.value])));
      setState('ok');
    } catch { if (!keepDraft) setState('error'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const changed = data.settings.filter(s => draft[s.key] !== s.value);
    if (!changed.length) { setMsg({ ok: false, ar: 'لا توجد تغييرات للحفظ.' }); return; }
    setBusy(true); setMsg(null);
    try {
      for (const s of changed) {
        const r = await fetch('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: s.key, value: draft[s.key], reason }) });
        if (!r.ok) {
          const d = await r.json().catch(() => ({})) as { error?: string };
          const e2 = ERR[d.error || ''] || 'تعذر الحفظ.';
          // Keep the draft and the reason so nothing typed is lost; refresh only the stored values.
          setMsg({ ok: false, ar: e2 }); await load(true); return;
        }
      }
      setReason(''); setMsg({ ok: true, ar: 'تم الحفظ وسُجّل في سجل التدقيق.' }); await load();
    } catch { setMsg({ ok: false, ar: 'تعذر الاتصال بالخادم. لم تُحذف تعديلاتك.' }); } finally { setBusy(false); }
  }

  if (state === 'denied') return <main className="page-main"><AdminShell><div className="page-hero"><h1><span lang="ar" dir="rtl">الإعدادات</span></h1></div><AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Fsettings" /></AdminShell></main>;
  return <main className="page-main"><AdminShell><div className="page-hero"><span className="eyebrow">الإدارة</span><h1><span lang="ar" dir="rtl">الإعدادات والوحدات</span></h1>
    <p><span lang="ar" dir="rtl">كل تغيير يحتاج سببًا ويُسجَّل في سجل التدقيق. النصوص نص عادي فقط.</span></p></div>
    {state === 'loading' && <AdminState kind="loading" />}
    {state === 'error' && <AdminState kind="error" onRetry={() => load()} />}
    {data && <>
      <section aria-labelledby="mods"><h2 id="mods"><span lang="ar" dir="rtl">الوحدات</span></h2>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th><span lang="ar" dir="rtl">الوحدة</span></th><th><span lang="ar" dir="rtl">من يراها</span></th><th><span lang="ar" dir="rtl">الحالة</span></th></tr></thead><tbody>
          {data.modules.map(m => <tr key={m.id}><td><Link href={m.path}><span lang="ar" dir="rtl">{m.nameAr}</span></Link></td>
            <td>{m.roles.map(r => <span key={r}><span lang="ar" dir="rtl">{ROLE[r] ?? r}</span>{' '}</span>)}</td>
            <td><span lang="ar" dir="rtl">{STATE[m.state]}</span></td></tr>)}
        </tbody></table></div></section>
      <section aria-labelledby="sets"><h2 id="sets"><span lang="ar" dir="rtl">الإعدادات</span></h2>
        <form onSubmit={save} className="correction-panel">
          {data.settings.map(s => {
            const ar = L[s.key] ?? s.key;
            const id = 'set-' + s.key.replace(/\./g, '-');
            if (s.key === 'points.first_correct') return <div key={s.key}><label htmlFor={id}><span lang="ar" dir="rtl">{ar}</span></label>
              <select id={id} value={String(draft[s.key] ?? '1')} onChange={e => setDraft(d => ({ ...d, [s.key]: e.target.value }))}>{POINTS_UI.map(p => <option key={p} value={p}>{Number(p).toLocaleString('ar-EG')}</option>)}</select></div>;
            if (s.key === 'events.retention_days') return <div key={s.key}><label htmlFor={id}><span lang="ar" dir="rtl">{ar}</span></label>
              <select id={id} value={String(draft[s.key] ?? '90')} onChange={e => setDraft(d => ({ ...d, [s.key]: e.target.value }))}>{RETENTION_UI.map(p => <option key={p} value={p}>{Number(p).toLocaleString('ar-EG')}</option>)}</select></div>;
            return typeof s.default === 'boolean'
              ? <div key={s.key}><label htmlFor={id}><input id={id} type="checkbox" checked={draft[s.key] === true} onChange={e => setDraft(d => ({ ...d, [s.key]: e.target.checked }))} /> <span lang="ar" dir="rtl">{ar}</span></label></div>
              : <div key={s.key}><label htmlFor={id}><span lang="ar" dir="rtl">{ar}</span></label>
                <textarea id={id} maxLength={500} rows={3} dir={s.key.endsWith('_ar') ? 'rtl' : 'ltr'} lang={s.key.endsWith('_ar') ? 'ar' : 'en'} value={String(draft[s.key] ?? '')} onChange={e => setDraft(d => ({ ...d, [s.key]: e.target.value }))} /></div>;
          })}
          <label htmlFor="set-reason"><span lang="ar" dir="rtl">سبب التغيير (١٠ إلى ٣٠٠ حرف)</span></label>
          <textarea id="set-reason" required minLength={10} maxLength={300} rows={2} value={reason} onChange={e => setReason(e.target.value)} />
          <button className="btn-primary" disabled={busy || reason.trim().length < 10}><span lang="ar" dir="rtl">حفظ</span></button>
        </form>
        {msg && <p role={msg.ok ? 'status' : 'alert'}><span lang="ar" dir="rtl">{msg.ar}</span></p>}
      </section></>}
  </AdminShell></main>;
}
