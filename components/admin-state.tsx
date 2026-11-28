"use client";
import type { ReactNode } from 'react';
import Link from '@/components/full-page-link';
import { STATE_TEXT, type AdminStateKind } from '@/lib/admin-shell';

/**
 * The five states of an admin page: loading, empty, error, stale, denied.
 * error never shows a number. stale shows `children` (the old data) under the notice.
 */
export function AdminState({ kind, onRetry, loginHref, children }: { kind: AdminStateKind; onRetry?: () => void; loginHref?: string; children?: ReactNode }) {
  const text = STATE_TEXT[kind];
  if (kind === 'loading') return <div role="status" aria-live="polite" className="empty-state">{text}</div>;
  if (kind === 'empty') return <div role="status" className="empty-state">{text}</div>;
  if (kind === 'error') return <div role="alert" className="error-note">{text}{onRetry && <> <button type="button" className="btn-outline" onClick={onRetry}>إعادة المحاولة</button></>}</div>;
  if (kind === 'stale') return <><div role="status" className="inline-notice">{text}{onRetry && <> <button type="button" className="btn-outline" onClick={onRetry}>تحديث</button></>}</div>{children}</>;
  return <div role="alert" className="empty-state">{text}{loginHref && <> <Link href={loginHref}>تسجيل الدخول</Link></>}</div>;
}

/** Table alternative for numbers shown as cards. A missing value shows a dash, never 0. */
export function AdminStatsTable({ caption, rows }: { caption: string; rows: [string, number | string | null | undefined][] }) {
  return <details><summary>عرض الأرقام كجدول</summary>
    <div className="admin-table-wrap"><table className="admin-table"><caption>{caption}</caption>
      <thead><tr><th scope="col">البند</th><th scope="col">القيمة</th></tr></thead>
      <tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v === null || v === undefined ? '—' : typeof v === 'number' ? v.toLocaleString('ar-EG') : v}</td></tr>)}</tbody>
    </table></div></details>;
}
