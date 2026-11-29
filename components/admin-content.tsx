"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { AdminState } from '@/components/admin-state';
import { AI_LABEL, DRAFT_LABEL, EditorPanel } from '@/components/editor-panel';

type Item = { id: string; title: string; world: string; status: string; revision: number; aiAssisted: boolean; updatedAt: string | null };
type Data = { items: Item[]; total: number; page: number; pageSize: number; statuses: string[]; worlds: string[] };

const STATUS: Record<string, string> = { IMPORTED: 'مستورد', NEEDS_SOURCE: 'يحتاج مصدرًا', NEEDS_REVIEW: 'يحتاج مراجعة' };
/** A status with no Arabic name shows its own code, so two different statuses never share a label. */
const statusLabel = (s: string) => STATUS[s] ?? 'حالة أخرى: ' + s;

/**
 * Content admin (NOOR-ADM-04, matrix A13). The list is read-only here; the text, the AI-assisted declaration, the revision list
 * (editor and time) and restore are in the existing EditorPanel. This page only edits drafts (matrix A17 is an owner decision).
 */
export function AdminContent() {
  const [data, setData] = useState<Data | null>(null), [state, setState] = useState<'loading' | 'denied' | 'ok' | 'error'>('loading');
  const [status, setStatus] = useState(''), [world, setWorld] = useState(''), [page, setPage] = useState(1), [openId, setOpenId] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/content/items?' + new URLSearchParams({ ...(status && { status }), ...(world && { world }), page: String(page) }), { cache: 'no-store' });
      if (r.status === 403 || r.status === 401) { setState('denied'); return; }
      if (!r.ok) throw Error();
      setData(await r.json() as Data); setState('ok');
    } catch { setState('error'); }
  }, [status, world, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (openId) editorRef.current?.focus(); }, [openId]);

  if (state === 'denied') return <main className="page-main"><AdminShell><div className="page-hero"><h1>المحتوى</h1></div><AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Fcontent" /></AdminShell></main>;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return <main className="page-main"><AdminShell><div className="page-hero"><span className="eyebrow">الإدارة</span><h1>المحتوى والإصدارات</h1>
    <p>كل تعديل يحفظ إصدارًا جديدًا ويُسجَّل في سجل التدقيق. لا نشر من هذه الصفحة: كل المواد مسودات. لا يُكتب نص قرآني أو حديثي بالآلة.</p></div>
    {state === 'loading' && !data && <AdminState kind="loading" />}
    {state === 'error' && !data && <AdminState kind="error" onRetry={load} />}
    {state === 'error' && data && <AdminState kind="stale" onRetry={load} />}
    {data && <>
      <div className="visual-queue-filters">
        <label>الحالة<select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">الكل</option>{data.statuses.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></label>
        <label>العالم<select value={world} onChange={e => { setWorld(e.target.value); setPage(1); }}><option value="">الكل</option>{data.worlds.map(w => <option key={w}>{w}</option>)}</select></label>
      </div>
      {data.items.length === 0 ? <AdminState kind="empty" /> : <div className="admin-table-wrap"><table className="admin-table"><caption>مواد المحتوى</caption>
        <thead><tr><th scope="col">العنوان</th><th scope="col">العالم</th><th scope="col">الحالة</th><th scope="col">الإصدار</th><th scope="col">تنبيه</th><th scope="col">إجراءات</th></tr></thead><tbody>
          {data.items.map(i => <tr key={i.id}><td>{i.title}</td><td>{i.world}</td><td>{statusLabel(i.status)}</td><td>{i.revision.toLocaleString('ar-EG')}</td>
            <td>{DRAFT_LABEL}{i.aiAssisted && <> · <strong>{AI_LABEL}</strong></>}</td>
            <td><button className="btn-outline" aria-label={'فتح في المحرر: ' + i.title} onClick={() => setOpenId(i.id)}>فتح في المحرر</button></td></tr>)}
        </tbody></table></div>}
      <div className="admin-pager"><button className="btn-outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>السابق</button><span>{page} / {pages}</span><button className="btn-outline" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>التالي</button></div>
    </>}
    {openId && <div ref={editorRef} tabIndex={-1} aria-label="المحرر">
      <EditorPanel id={openId} />
      <button className="btn-outline" onClick={() => { setOpenId(null); load(); }}>إغلاق المحرر وتحديث القائمة</button>
    </div>}
  </AdminShell></main>;
}
