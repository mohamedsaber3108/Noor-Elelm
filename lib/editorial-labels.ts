/**
 * Arabic labels for editorial codes (NOOR-ADM-07 follow-up). One table for the dashboard (components/admin-editorial.tsx)
 * and the CSV export (lib/editorial-report.ts), so a code never shows raw in the Arabic column and the two never drift.
 * No imports: safe in the client bundle.
 */
export const STATUS_AR: Readonly<Record<string, string>> = { IMPORTED: "مستورد", NEEDS_SOURCE: "يحتاج مصدرًا", DRAFT: "مسودة" };
export const DECISION_AR: Readonly<Record<string, string>> = { APPROVE: "موافقة", REJECT: "رفض", REQUEST_CHANGES: "طلب تعديل" };
/** A status with no Arabic name yet is still named as a status, never left as a bare code. */
export const statusAr = (code: string) => STATUS_AR[code] ?? "حالة أخرى: " + code;
export const decisionAr = (code: string) => DECISION_AR[code] ?? "قرار آخر";
