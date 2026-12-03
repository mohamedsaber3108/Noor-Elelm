"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { AdminState } from '@/components/admin-state';
import { useConfirm } from '@/components/confirm-dialog';

type Q = { id: string; digest: string; level: string; type: string; question: string; options: { key: string; label: string }[]; correctKey: string; hint: string; explanation: string; sourceUrl: string; status: string; reviewedBy: string | null };
type Data = { questions: Q[]; total: number; page: number; pageSize: number; counts: Record<string, number>; can: { approve: boolean } };
type Form = { id: string | null; level: string; type: string; question: string; options: string; correct: string; hint: string; explanation: string; sourceUrl: string };

const STATUS: Record<string, string> = { DRAFT: 'مسودة', APPROVED: 'معتمد', RETIRED: 'متوقف' };
const TYPE: Record<string, string> = { choice: 'اختيار من متعدد', boolean: 'صح أو خطأ', ordering: 'ترتيب' };
const LEVELS = ['سهل', 'متوسط', 'متقدم'];
const ERR: Record<string, string> = {
  INVALID_QUESTION: 'بعض الحقول غير صالحة. راجع السؤال والخيارات والإجابة والرابط (https فقط).',
  SELF_APPROVAL_REFUSED: 'لا يمكنك اعتماد سؤال كنت آخر من عدّله. يعتمده شخص آخر.',
  APPROVE_PERMISSION_REQUIRED: 'ليست لديك صلاحية الاعتماد.',
  NOT_DRAFT: 'لا يُعتمد إلا السؤال في حالة مسودة.',
  QUESTION_CHANGED: 'تغيّر هذا السؤال بعد أن عرضتَه. حدّث الصفحة وراجعه من جديد قبل الاعتماد.',
  NOT_EDITABLE: 'لا يمكن تعديل هذا السؤال في حالته الحالية.',
  QUESTION_RETIRED: 'السؤال متوقف ولا يمكن تعديله.',
  ALREADY_RETIRED: 'السؤال متوقف بالفعل.',
  NOT_FOUND: 'لم نجد هذا السؤال.',
  BAD_ORIGIN: 'تعذر التحقق من مصدر الطلب. أعد تحميل الصفحة.',
  AUDIT_UNAVAILABLE: 'تعذر كتابة سجل التدقيق. لم يتغير شيء.',
};
const FIELD: Record<string, string> = { question: 'السؤال', options: 'الخيارات', correctKey: 'الإجابة', explanation: 'الشرح', sourceUrl: 'الرابط', hint: 'التلميح', level: 'المستوى', type: 'النوع' };
const KEYS = 'abcdefgh';
const empty: Form = { id: null, level: 'سهل', type: 'choice', question: '', options: '', correct: '1', hint: '', explanation: '', sourceUrl: 'https://' };

/** The form keeps options as one line each; keys a, b, c ... follow the line order. For ordering the line order IS the correct order. */
function toBody(f: Form) {
  const labels = f.type === 'boolean' ? ['صحيح', 'خطأ'] : f.options.split('\n').map(s => s.trim()).filter(Boolean);
  const options = labels.map((label, i) => ({ key: KEYS[i] ?? 'z' + i, label }));
  const correctKey = f.type === 'ordering' ? options.map(o => o.key).join(',') : (options[Number(f.correct) - 1]?.key ?? '');
  return { level: f.level, type: f.type, question: f.question, options, correctKey, hint: f.hint, explanation: f.explanation, sourceUrl: f.sourceUrl };
}
function fromQuestion(q: Q): Form {
  const idx = q.options.findIndex(o => o.key === q.correctKey);
  return { id: q.id, level: q.level, type: q.type, question: q.question, options: q.options.map(o => o.label).join('\n'), correct: String(idx >= 0 ? idx + 1 : 1), hint: q.hint, explanation: q.explanation, sourceUrl: q.sourceUrl };
}

/**
 * Everything the approver is approving, in the row next to the Approve button: the question, every option with the correct one
 * marked, the explanation, the hint and the source link. These are exactly the values the digest covers (lib/question-admin.ts rowDigest).
 * For an ordering question correctKey lists the keys in the correct order, so the options are shown numbered in that order.
 */
function QuestionDetail({ q }: { q: Q }) {
  const ordering = q.type === 'ordering';
  const order = ordering ? q.correctKey.split(',').map(k => q.options.find(o => o.key === k)).filter((o): o is { key: string; label: string } => !!o) : [];
  return <div>
    <strong>{q.question}</strong>
    {ordering
      ? <><p>الترتيب الصحيح:</p><ol>{order.map(o => <li key={o.key}>{o.label}</li>)}</ol></>
      : <><p>الخيارات:</p><ul>{q.options.map(o => <li key={o.key}>{o.label}{o.key === q.correctKey && <> <strong>(الإجابة الصحيحة)</strong></>}</li>)}</ul></>}
    <p>الشرح: {q.explanation}</p>
    {q.hint && <p>التلميح: {q.hint}</p>}
    <p>المصدر: {q.sourceUrl.startsWith('https://') ? <a href={q.sourceUrl} target="_blank" rel="noopener noreferrer" dir="ltr">{q.sourceUrl}</a> : <bdi dir="ltr">{q.sourceUrl}</bdi>}</p>
  </div>;
}

export function AdminQuestions() {
  const [data, setData] = useState<Data | null>(null), [state, setState] = useState<'loading' | 'denied' | 'ok' | 'error'>('loading');
  const [status, setStatus] = useState(''), [level, setLevel] = useState(''), [page, setPage] = useState(1);
  const [form, setForm] = useState<Form | null>(null), [msg, setMsg] = useState(''), [msgErr, setMsgErr] = useState(false), [busy, setBusy] = useState(false);
  const [askConfirm, confirmDialog] = useConfirm();

  // The status message region stays mounted (a live region must exist before its text changes). After every action the message
  // gets focus, so a keyboard or screen-reader user lands on the result; opening the form moves focus to its title.
  const msgRef = useRef<HTMLDivElement>(null), formTitleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (msg) msgRef.current?.focus(); }, [msg]);
  const formOpen = form !== null, formId = form?.id ?? null;
  useEffect(() => { if (formOpen) formTitleRef.current?.focus(); }, [formOpen, formId]);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/questions?' + new URLSearchParams({ ...(status && { status }), ...(level && { level }), page: String(page) }), { cache: 'no-store' });
      if (r.status === 403 || r.status === 401) { setState('denied'); return; }
      if (!r.ok) throw Error();
      setData(await r.json() as Data); setState('ok');
    } catch { setState('error'); }
  }, [status, level, page]);
  useEffect(() => { load(); }, [load]);

  async function send(method: 'POST' | 'PUT', body: object, ok: string) {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/admin/questions', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({})) as { error?: string; fields?: string[] };
      if (r.ok) { setMsg(ok); setMsgErr(false); setForm(null); await load(); return; }
      if (d.error === 'QUESTION_CHANGED') await load(); // show the question as it is now, so it can be reviewed again
      const fields = d.fields?.map(f => FIELD[f]).filter(Boolean).join('، ');
      setMsg((d.error && ERR[d.error] || 'تعذر تنفيذ العملية.') + (fields ? ' الحقول: ' + fields : '')); setMsgErr(true);
    } catch { setMsg('تعذر الاتصال. حاول مرة أخرى.'); setMsgErr(true); } finally { setBusy(false); }
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    return form.id ? send('PUT', { id: form.id, action: 'edit', ...toBody(form) }, 'تم حفظ التعديل. السؤال المعتمد يعود إلى مسودة.') : send('POST', toBody(form), 'تمت إضافة السؤال كمسودة.');
  };
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm(f => f && { ...f, [k]: e.target.value });

  if (state === 'denied') return <main className="page-main"><AdminShell><div className="page-hero"><h1>بنك الأسئلة</h1></div><AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Fquestions" /></AdminShell></main>;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return <main className="page-main"><AdminShell>{confirmDialog}<div className="page-hero"><span className="eyebrow">الإدارة</span><h1>بنك الأسئلة</h1>
    <p>لا يصل إلى المتعلمين إلا السؤال المعتمد. كل تغيير يُسجَّل في سجل التدقيق. السؤال المعتمد الذي يُعدَّل يعود إلى مسودة. لا حذف: الإيقاف يُبقي السجل.</p></div>
    {state === 'loading' && !data && <AdminState kind="loading" />}
    {state === 'error' && !data && <AdminState kind="error" onRetry={load} />}
    {state === 'error' && data && <AdminState kind="stale" onRetry={load} />}
    <div ref={msgRef} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true" className={msgErr ? 'error-note' : undefined}>{msg}</div>
    {data && <div className="admin-stats">{Object.entries(STATUS).map(([k, l]) => <div key={k}><span>{l}</span><strong>{String(data.counts[k] ?? 0)}</strong></div>)}</div>}
    <p><button className="btn-primary" onClick={() => { setForm({ ...empty }); setMsg(''); }}>إضافة سؤال</button></p>
    {form && <form className="correction-panel" aria-labelledby="q-form-title" onSubmit={save} onKeyDown={e => { if (e.key === 'Escape') setForm(null); }}>
      <h2 id="q-form-title" ref={formTitleRef} tabIndex={-1}>{form.id ? 'تعديل سؤال' : 'سؤال جديد'}</h2>
      <label>المستوى<select value={form.level} onChange={set('level')}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></label>
      <label>النوع<select value={form.type} onChange={set('type')}>{Object.entries(TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>السؤال<textarea required minLength={5} maxLength={500} rows={2} value={form.question} onChange={set('question')} /></label>
      {form.type !== 'boolean' && <label>{form.type === 'ordering' ? 'العناصر بالترتيب الصحيح (عنصر في كل سطر، ويُخلط الترتيب للمتعلم)' : 'الخيارات (خيار في كل سطر، من اثنين إلى ثمانية)'}<textarea required rows={5} value={form.options} onChange={set('options')} /></label>}
      {form.type === 'boolean' && <p>الخياران: صحيح وخطأ.</p>}
      {form.type !== 'ordering' && <label>رقم الإجابة الصحيحة (بحسب ترتيب الأسطر){form.type === 'boolean' ? ': ١ صحيح، ٢ خطأ' : ''}<input type="number" min={1} max={form.type === 'boolean' ? 2 : 8} required value={form.correct} onChange={set('correct')} /></label>}
      <label>تلميح (اختياري)<input maxLength={300} value={form.hint} onChange={set('hint')} /></label>
      <label>شرح الإجابة<textarea required maxLength={1000} rows={3} value={form.explanation} onChange={set('explanation')} /></label>
      <label>رابط المصدر (https فقط)<input type="url" dir="ltr" required maxLength={500} value={form.sourceUrl} onChange={set('sourceUrl')} /></label>
      <button className="btn-primary" disabled={busy}>{busy ? 'جار الحفظ…' : 'حفظ'}</button> <button type="button" className="btn-outline" onClick={() => setForm(null)}>إلغاء</button>
    </form>}
    <div className="visual-queue-filters">
      <label>الحالة<select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">الكل</option>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>المستوى<select value={level} onChange={e => { setLevel(e.target.value); setPage(1); }}><option value="">الكل</option>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></label>
    </div>
    {data && (data.questions.length === 0 ? <AdminState kind="empty" /> : <div className="admin-table-wrap"><table className="admin-table"><caption>الأسئلة</caption>
      <thead><tr><th scope="col">السؤال</th><th scope="col">المستوى</th><th scope="col">النوع</th><th scope="col">الحالة</th><th scope="col">إجراءات</th></tr></thead><tbody>
        {data.questions.map(q => <tr key={q.id}><td><QuestionDetail q={q} /></td><td>{q.level}</td><td>{TYPE[q.type] ?? q.type}</td><td>{STATUS[q.status] ?? q.status}</td>
          <td>
            {q.status !== 'RETIRED' && <button className="btn-outline" aria-label={'تعديل: ' + q.question} onClick={() => { setForm(fromQuestion(q)); setMsg(''); }}>تعديل</button>}
            {q.status === 'DRAFT' && data.can.approve && <button className="btn-outline" disabled={busy} aria-label={'اعتماد: ' + q.question} onClick={() => send('PUT', { id: q.id, action: 'approve', digest: q.digest }, 'تم اعتماد السؤال. سيصل إلى المتعلمين.')}>اعتماد</button>}
            {q.status !== 'RETIRED' && <button className="btn-outline" disabled={busy} aria-label={'إيقاف: ' + q.question} onClick={async () => { if (await askConfirm({ message: (q.question.trim() ? 'إيقاف السؤال «' + (Array.from(q.question).length > 80 ? Array.from(q.question).slice(0, 80).join('') + '…' : q.question) + '»؟' : 'إيقاف هذا السؤال؟') + ' لن يصل إلى المتعلمين، ويبقى السجل.', confirmLabel: 'إيقاف السؤال' })) send('PUT', { id: q.id, action: 'retire' }, 'تم إيقاف السؤال.'); }}>إيقاف</button>}
          </td></tr>)}
      </tbody></table></div>)}
    <div className="admin-pager"><button className="btn-outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>السابق</button><span>{page} / {pages}</span><button className="btn-outline" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>التالي</button></div>
  </AdminShell></main>;
}
