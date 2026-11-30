import { can, type PermissionKey } from "@/lib/rbac";

/**
 * Admin navigation and state texts (NOOR-ADM-01, matrix row A10). Plain TypeScript so tests can import it.
 * Content link: /admin/content (NOOR-ADM-04).
 * Every label is Arabic only.
 */
export type NavItem = { href: string; label: string; permission: PermissionKey };

export const ADMIN_NAV: readonly NavItem[] = [
  { href: "/admin", label: "نظرة عامة", permission: "review.read" },
  { href: "/admin/editorial", label: "لوحة التحرير", permission: "editorial.read_dashboard" },
  { href: "/admin/content", label: "المحتوى", permission: "content.edit" },
  { href: "/admin/questions", label: "بنك الأسئلة", permission: "quiz.manage" },
  { href: "/admin/corrections", label: "البلاغات", permission: "corrections.manage" },
  { href: "/admin/infographics", label: "الإنفوجرافيك", permission: "visuals.read_queue" },
  { href: "/admin/users", label: "المستخدمون", permission: "users.manage" },
  { href: "/admin/kpis", label: "مؤشرات المتعلمين", permission: "users.manage" },
  { href: "/admin/audit", label: "سجل التدقيق", permission: "audit.read" },
  { href: "/admin/ai", label: "المساعد الذكي", permission: "users.manage" },
  { href: "/admin/system", label: "حالة النظام", permission: "users.manage" },
  { href: "/admin/settings", label: "الإعدادات", permission: "settings.manage" },
];

/** Links this role may use. Unknown or missing role: none. */
export function visibleNav(role: string | null | undefined): NavItem[] {
  return role ? ADMIN_NAV.filter((i) => can(role, i.permission)) : [];
}

export type AdminStateKind = "loading" | "empty" | "error" | "stale" | "denied";

/** No digit in the error text on purpose: a failed query must never look like a zero. */
export const STATE_TEXT: Record<AdminStateKind, string> = {
  loading: "جارٍ التحميل…",
  empty: "لا توجد بيانات بعد.",
  error: "تعذر تحميل البيانات. لا نعرف القيمة الآن. حاول مرة أخرى.",
  stale: "هذه البيانات قديمة. تعذر التحديث، وقد تكون الأرقام تغيّرت.",
  denied: "ليست لديك صلاحية لهذه الصفحة.",
};

const ENV_NAMES: Record<string, string> = { staging: "اختبار", development: "تطوير", test: "اختبار", preview: "معاينة" };

/** Banner text for a non-production environment; null for production or no value. */
export function envBanner(environment: string | null | undefined): string | null {
  const e = (environment ?? "").trim().toLowerCase();
  if (!e || e === "production") return null;
  return "بيئة " + (ENV_NAMES[e] ?? "غير الإنتاج") + ": ليست البيانات الحقيقية للموقع.";
}
