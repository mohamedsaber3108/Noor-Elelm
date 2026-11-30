"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { AdminState } from '@/components/admin-state';

type Tool = { name: string; description: string; kind: string; needs_confirm: boolean; input_schema: { properties?: Record<string, { type?: string; enum?: string[]; maxLength?: number; minimum?: number; maximum?: number }>; required?: string[] } };
type Proposal = { id: string; tool: string; status: string; args_hash: string; diff_preview: Record<string, unknown> & { summary?: string; note_body?: string }; created_at: string; expires_at: string };

const TOOL_LABEL: Record<string, string> = {
  list_admin_requests: 'طلبات الترقية المعلّقة', editorial_queue_summary: 'ملخص مواد التحرير', list_audit_events: 'آخر أحداث التدقيق',
  draft_editorial_note: 'مسودة ملاحظة تحريرية', assign_admin_request: 'إسناد طلب ترقية إلى مدير',
};
const FIELD_LABEL: Record<string, string> = {
  limit: 'عدد الصفوف', target_kind: 'نوع الهدف', target_id: 'معرّف الهدف', body: 'نص الملاحظة', request_id: 'معرّف الطلب', assignee_id: 'معرّف المدير المُسنَد إليه',
};
const ENUM_LABEL: Record<string, string> = { content: 'مادة', review: 'قرار مراجعة' };
const STATUS: Record<string, string> = { pending: 'ينتظر التأكيد', confirmed: 'نُفِّذ', rejected: 'أُلغي', expired: 'انتهت مدته', failed: 'فشل' };
const ERR: Record<string, string> = {
  ai_disabled: 'المساعد الذكي متوقف حاليًا.', forbidden: 'ليست لديك صلاحية لهذا الإجراء.', rate_limited: 'بلغت الحد المسموح. حاول لاحقًا.',
  invalid_args: 'المدخلات غير صالحة.', unknown_tool: 'هذه الأداة غير موجودة.', proposal_expired: 'انتهى هذا الاقتراح أو استُخدم.',
  proposal_altered: 'تغيّر الاقتراح أو هدفه. اطلب اقتراحًا جديدًا.', step_up_required: 'يحتاج هذا الاقتراح تأكيد كلمة المرور.', BAD_ORIGIN: 'تعذر التحقق من مصدر الطلب. أعد تحميل الصفحة.',
};
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Admin AI panel (NOOR-ADM-AI-02). A structured tool panel: the admin picks a tool and fills its fields. No model is called.
 * Read tools run at once. Write tools only create a proposal; nothing changes until the admin presses "تأكيد" on it.
 * After every action focus moves to the status message (a live region that stays mounted).
 */
export function AdminAi() {
  const [tools, setTools] = useState<Tool[]>([]), [proposals, setProposals] = useState<Proposal[]>([]), [enabled, setEnabled] = useState<boolean | null>(null);
  const [state, setState] = useState<'loading' | 'denied' | 'ok' | 'error'>('loading');
  const [msg, setMsg] = useState(''), [msgErr, setMsgErr] = useState(false), [busy, setBusy] = useState(false), [result, setResult] = useState<{ tool: string; text: string } | null>(null);
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const msgRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (msg) msgRef.current?.focus(); }, [msg]);

  const load = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([fetch('/api/admin/ai/tools', { cache: 'no-store' }), fetch('/api/admin/ai/proposals', { cache: 'no-store' })]);
      if ([t.status, p.status].some(s => s === 401 || s === 403)) { setState('denied'); return; }
      if (!t.ok || !p.ok) throw Error();
      setTools((await t.json() as { tools: Tool[] }).tools);
      const pd = await p.json() as { enabled: boolean; proposals: Proposal[] };
      setEnabled(pd.enabled); setProposals(pd.proposals); setState('ok');
    } catch { setState('error'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function post(url: string, body: unknown) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { r, d: await r.json().catch(() => ({})) as { error?: string; message?: string } & Record<string, unknown> };
  }
  const fail = (d: { error?: string; message?: string }) => { setMsg(d.message || (d.error && ERR[d.error]) || 'تعذر تنفيذ العملية.'); setMsgErr(true); };

  async function runTool(t: Tool) {
    setBusy(true); setMsg(''); setResult(null);
    const props = t.input_schema.properties ?? {}, v = values[t.name] ?? {};
    const input: Record<string, unknown> = {};
    for (const [k, def] of Object.entries(props)) { const raw = (v[k] ?? '').trim(); if (raw !== '') input[k] = def.type === 'integer' ? Number(raw) : raw; }
    try {
      const { r, d } = await post('/api/admin/ai/tools', { tool: t.name, input });
      if (!r.ok) { fail(d); return; }
      if (r.status === 201) { setMsg('أُنشئ اقتراح ينتظر تأكيدك. لم يتغير شيء بعد.'); setMsgErr(false); await load(); return; }
      const call = d.tool_call as { result: unknown; source?: string };
      setResult({ tool: t.name, text: JSON.stringify(call.result, null, 2) + (call.source ? '\n' + call.source : '') });
      setMsg('تم تشغيل الأداة.'); setMsgErr(false);
    } catch { setMsg('تعذر الاتصال. حاول مرة أخرى.'); setMsgErr(true); } finally { setBusy(false); }
  }

  async function decide(p: Proposal, action: 'confirm' | 'reject') {
    setBusy(true); setMsg('');
    try {
      const { r, d } = await post(`/api/admin/ai/proposals/${encodeURIComponent(p.id)}/${action}`, action === 'confirm' ? { args_hash: p.args_hash } : {});
      if (r.ok) { setMsg(action === 'confirm' ? 'تم التنفيذ بعد تأكيدك.' : 'أُلغي الاقتراح ولم يتغير شيء.'); setMsgErr(false); }
      else fail(d);
      await load();
    } catch { setMsg('تعذر الاتصال. حاول مرة أخرى.'); setMsgErr(true); } finally { setBusy(false); }
  }

  if (state === 'denied') return <main className="page-main"><AdminShell><div className="page-hero"><h1>المساعد الذكي</h1></div><AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Fai" /></AdminShell></main>;
  return <main className="page-main"><AdminShell><div className="page-hero"><span className="eyebrow">الإدارة</span><h1>المساعد الذكي للإدارة</h1>
    <p>لوحة أدوات منظمة: تختار الأداة وتملأ حقولها. لا يُستدعى أي نموذج ذكاء اصطناعي. أدوات القراءة تعمل فورًا، وأدوات الكتابة تُنشئ اقتراحًا لا ينفَّذ إلا بتأكيدك. لا نشر من هنا.</p></div>
    {state === 'loading' && <AdminState kind="loading" />}
    {state === 'error' && <AdminState kind="error" onRetry={load} />}
    <div ref={msgRef} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true" className={msgErr ? 'error-note' : undefined}>{msg}</div>
    {state === 'ok' && <>
      <p><strong>حالة المساعد: {enabled ? 'مفعّل' : 'متوقف'}</strong>{!enabled && ' (يُفعَّل من صفحة الإعدادات، خيار «المساعد الذكي للإدارة مفعّل»). تبقى الاقتراحات المعلّقة قابلة للإلغاء.'}</p>
      <section aria-labelledby="ai-tools"><h2 id="ai-tools">الأدوات المتاحة لك</h2>
        {tools.length === 0 ? <AdminState kind="empty" /> : tools.map(t => <form key={t.name} className="correction-panel" aria-labelledby={'tool-' + t.name} onSubmit={e => { e.preventDefault(); runTool(t); }}>
          <h3 id={'tool-' + t.name}>{TOOL_LABEL[t.name] ?? 'أداة'} <small>({t.needs_confirm ? 'كتابة بتأكيد' : 'قراءة'})</small></h3>
          <p>{t.description}</p>
          {Object.entries(t.input_schema.properties ?? {}).map(([k, def]) => {
            const id = `f-${t.name}-${k}`, v = values[t.name]?.[k] ?? '';
            const set = (x: string) => setValues(s => ({ ...s, [t.name]: { ...s[t.name], [k]: x } }));
            const req = t.input_schema.required?.includes(k);
            return <label key={k} htmlFor={id}>{FIELD_LABEL[k] ?? 'حقل'}{req ? '' : ' (اختياري)'}
              {def.enum ? <select id={id} required={req} value={v} onChange={e => set(e.target.value)}><option value="">اختر</option>{def.enum.map(o => <option key={o} value={o}>{ENUM_LABEL[o] ?? o}</option>)}</select>
                : k === 'body' ? <textarea id={id} required={req} rows={4} maxLength={def.maxLength} value={v} onChange={e => set(e.target.value)} />
                : <input id={id} required={req} type={def.type === 'integer' ? 'number' : 'text'} min={def.minimum} max={def.maximum} maxLength={def.maxLength} dir={def.type === 'integer' ? undefined : 'ltr'} value={v} onChange={e => set(e.target.value)} />}
            </label>;
          })}
          <button className="btn-primary" disabled={busy || !enabled}>{t.needs_confirm ? 'إنشاء اقتراح' : 'تشغيل'}</button>
          {result?.tool === t.name && <pre dir="ltr" aria-label="نتيجة الأداة">{result.text}</pre>}
        </form>)}
      </section>
      <section aria-labelledby="ai-proposals"><h2 id="ai-proposals">اقتراحاتك</h2>
        {proposals.length === 0 ? <AdminState kind="empty" /> : <ul style={{ listStyle: 'none', padding: 0 }}>{proposals.map(p => <li key={p.id} className="correction-panel">
          <strong>{TOOL_LABEL[p.tool] ?? 'أداة'}</strong> · {STATUS[p.status] ?? p.status}
          <p>{p.diff_preview.summary}</p>
          {typeof p.diff_preview.note_body === 'string' && <blockquote>{p.diff_preview.note_body}</blockquote>}
          <small>تنتهي مدته: {when(p.expires_at)}</small>
          {p.status === 'pending' && <p>
            <button className="btn-primary" disabled={busy || !enabled} aria-label={'تأكيد: ' + (p.diff_preview.summary ?? '')} onClick={() => decide(p, 'confirm')}>تأكيد</button>{' '}
            <button className="btn-outline" disabled={busy} aria-label={'إلغاء: ' + (p.diff_preview.summary ?? '')} onClick={() => decide(p, 'reject')}>إلغاء</button>
          </p>}
        </li>)}</ul>}
      </section>
    </>}
  </AdminShell></main>;
}
