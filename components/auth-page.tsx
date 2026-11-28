"use client";
import { useEffect, useRef, useState } from 'react';
import Link from '@/components/full-page-link';
import { usePublicSettings, textOr } from '@/components/use-public-settings';

// One source for the closed notice (page state and the refused-request path).
const CLOSED_AR = 'التسجيل مغلق مؤقتًا. يمكن لأصحاب الحسابات الحالية تسجيل الدخول.';
const CLOSED_EN = 'Registration is temporarily closed. Existing account holders can still sign in.';
// Shown together when sign-in is refused because an admin suspended the account (N-18a).
const SUSPENDED_AR = 'هذا الحساب موقوف. تواصل مع فريق الموقع من صفحة المساعدة.';
const SUSPENDED_EN = 'Your account is suspended. Contact support from the help page.';

const messages: Record<string, string> = {
  INVALID_CREDENTIALS: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  ACCOUNT_SUSPENDED: SUSPENDED_AR,
  EMAIL_TAKEN: 'هذا البريد مسجّل من قبل. جرّب تسجيل الدخول.',
  RATE_LIMITED: 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.',
  INVALID_INPUT: 'راجع المدخلات: كلمة المرور 10 أحرف على الأقل والاسم حرفان على الأقل.',
  DATABASE_UNAVAILABLE: 'الخدمة غير متاحة مؤقتًا. حاول لاحقًا.',
  REGISTRATION_CLOSED: CLOSED_AR,
  BAD_ORIGIN: 'تعذر التحقق من مصدر الطلب. أعد تحميل الصفحة.',
};

function returnTarget() {
  const v = new URLSearchParams(window.location.search).get('return_to') || '/dashboard';
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') && !/^\/(login|register)/.test(v) ? v : '/dashboard';
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const register = mode === 'register';
  const ps = usePublicSettings();
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const refused = useRef(false), noticeRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await fetch('/api/auth/' + mode, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(register ? { name, email, password } : { email, password }) });
      if (!r.ok) { const d = await r.json().catch(() => ({})) as { error?: string }; if (d.error === 'REGISTRATION_CLOSED') { refused.current = true; setRegOpen(false); return; } setError(messages[d.error || ''] || 'تعذر إكمال الطلب. حاول مرة أخرى.'); return; }
      const d = await r.json().catch(() => ({})) as { mfa?: string };
      // Staff finish MFA first; nothing else works for them until then.
      window.location.replace(d.mfa === 'required' ? '/mfa?return_to=' + encodeURIComponent(returnTarget()) : returnTarget());
    } catch { setError('تعذر الاتصال بالخادم. تحقق من الشبكة وحاول مرة أخرى.'); } finally { setBusy(false); }
  }
  const [search, setSearch] = useState('');
  useEffect(() => { setSearch(window.location.search); }, []);
  // null while unknown: the register form stays hidden. A failed fetch counts as closed. The server refuses sign-up anyway when closed.
  const [regOpen, setRegOpen] = useState<boolean | null>(null);
  useEffect(() => {
    if (!register) return;
    fetch('/api/auth/session', { cache: 'no-store' }).then(r => r.json()).then((d: { registrationOpen?: boolean }) => setRegOpen(d.registrationOpen !== false)).catch(() => setRegOpen(false));
  }, [register]);
  const closed = register && regOpen === false;
  // After a refused submit the form is gone: move focus to the notice.
  useEffect(() => { if (closed && refused.current) noticeRef.current?.focus(); }, [closed]);
  const pending = register && regOpen === null;
  const invite = register && regOpen === true;
  return <main className="page-main"><div className="page-hero"><span className="eyebrow">حسابك</span><h1>{invite ? 'أنشئ حسابًا.' : register ? 'حسابك.' : 'سجّل الدخول.'}</h1><p>{invite ? 'احفظ تقدمك ومفضلتك ونقاط التجربة.' : register ? 'يمكن لأصحاب الحسابات الحالية تسجيل الدخول.' : 'تابع من حيث توقفت.'}</p></div>
    <div className="correction-panel">{closed ? <div ref={noticeRef} tabIndex={-1} role="status" className="error-note"><p lang="ar" dir="rtl">{textOr(ps['site.registration_note_ar'], CLOSED_AR)}</p><p lang="en" dir="ltr">{textOr(ps['site.registration_note_en'], CLOSED_EN)}</p></div> : pending ? <div role="status"><p lang="ar" dir="rtl">جارٍ التحميل…</p><p lang="en" dir="ltr">Loading…</p></div> : <form onSubmit={submit}>
      {register && <label>الاسم<input required minLength={2} maxLength={60} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>}
      <label>البريد الإلكتروني<input required type="email" dir="ltr" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>كلمة المرور<input required type="password" dir="ltr" minLength={register ? 10 : 1} maxLength={200} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      {register && <small>10 أحرف على الأقل.</small>}
      {error && (error === SUSPENDED_AR ? <div role="alert" className="error-note"><p lang="ar" dir="rtl">{SUSPENDED_AR}</p><p lang="en" dir="ltr">{SUSPENDED_EN}</p></div> : <p role="alert" className="error-note">{error}</p>)}
      <button className="btn-primary" disabled={busy}>{busy ? 'لحظة…' : register ? 'إنشاء الحساب' : 'دخول'}</button>
    </form>}
    {register ? <Link href={'/login' + search}>لدي حساب. تسجيل الدخول</Link> : <><Link href={'/register' + search}>ليس لدي حساب. إنشاء حساب</Link><br /><Link href="/forgot">نسيت كلمة المرور؟ <span lang="en" dir="ltr">Forgot your password?</span></Link></>}
    </div></main>;
}
