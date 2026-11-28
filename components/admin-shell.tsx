"use client";
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Link from '@/components/full-page-link';
import { envBanner, visibleNav } from '@/lib/admin-shell';

/**
 * One admin frame: environment banner, nav limited to what the role may use, then the page.
 * `role` and `environment` are props for tests or pages that already know them.
 * When `role` is not passed, the shell reads both from /api/auth/session?peek=1.
 * Until the role is known, no nav is shown (never a link the person cannot use).
 */
export function AdminShell({ children, role, environment }: { children: ReactNode; role?: string | null; environment?: string | null }) {
  const [who, setWho] = useState<{ role: string | null; environment: string | null }>({ role: role ?? null, environment: environment ?? null });
  useEffect(() => {
    if (role !== undefined) return;
    fetch('/api/auth/session?peek=1', { cache: 'no-store' })
      .then(r => r.json() as Promise<{ user?: { role?: string } | null; environment?: string }>)
      .then(d => setWho({ role: d.user?.role ?? null, environment: d.environment ?? null }))
      .catch(() => { /* no role known: no nav, no banner */ });
  }, [role]);
  const banner = envBanner(who.environment), items = visibleNav(who.role);
  return <>
    {banner && <div role="note" style={{ padding: '8px 14px', margin: '0 0 12px', border: '2px solid currentColor', borderRadius: 12, fontWeight: 700 }}>{banner}</div>}
    {items.length > 0 && <nav className="admin-nav" aria-label="أقسام الإدارة">{items.map((i, n) => <span key={i.href}>{n > 0 && ' · '}<Link href={i.href}>{i.label}</Link></span>)}</nav>}
    {children}
  </>;
}
