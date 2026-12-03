/**
 * Admin settings and module registry (N-17).
 * A fixed registry of known keys: no free keys. Each key has a zod schema and a default. Values are stored as JSON
 * strings in the `settings` table (migration 0009).
 * Reads: a missing table (migration 0009 not applied yet), a missing row or a corrupt value gives the default.
 * Any OTHER database error is treated as unknown state: feature flags then read as OFF (fail closed, the kill switch
 * must not fail open), while text notes still fall back to their defaults. Text values are plain text: the UI renders
 * them as text nodes only, and tags, control characters and bidi control marks are refused on write.
 * These keys hold no secrets. Do not add a secret key here.
 */
import { z } from "zod";
import { AUDIT_UNAVAILABLE, auditStatement, runAudited } from "@/lib/audit";

// Plain text, 1 to 500 chars, no tags, no control characters (newline and tab allowed), no bidi control marks.
const plain = z.string().trim().min(1).max(500)
  .refine((s) => !/[<>]/.test(s), "NO_TAGS")
  .refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s), "NO_CONTROL")
  .refine((s) => !/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/.test(s), "NO_BIDI_CONTROL");

export const PRICING_NOTE_AR = "الخطط المدفوعة غير معروضة حاليًا. المعرفة الأساسية متاحة مجانًا حاليًا، ولا يوجد بيع أو دفع الآن.";
export const PRICING_NOTE_EN = "Not available yet. Basic knowledge is free for now.";
/** Free tier line on /pricing (order 019 O19-10d): words only. No price is typed in the frontend; prices will come only from the shared packages service. */
export const FREE_TIER_NOTE_AR = "بلا دفع حاليًا";
export const REGISTRATION_NOTE_AR = "التسجيل مغلق مؤقتًا. يمكن لأصحاب الحسابات الحالية تسجيل الدخول.";
export const REGISTRATION_NOTE_EN = "Registration is temporarily closed. Existing account holders can still sign in.";

export const POINTS_CHOICES = ["0", "1", "2", "3", "5"] as const;
/** Days a server-side event row is kept (S03, docs/EVENTS_DESIGN.md). */
export const EVENT_RETENTION_CHOICES = ["30", "60", "90"] as const;

export const SETTINGS = {
  "feature.game_enabled": { schema: z.boolean(), default: true as boolean | string },
  "feature.corrections_enabled": { schema: z.boolean(), default: true as boolean | string },
  // Admin AI kill switch (NOOR-ADM-AI-01). Default OFF. Not a public key: it never reaches getPublicSettings.
  "admin.ai_enabled": { schema: z.boolean(), default: false as boolean | string },
  // Points for the first correct answer to a question (order 019 O19-10a). Points are not money. A small fixed set, so a
  // typo cannot hand out 1000 points; "0" stops new points. Not public: points.* never reaches getPublicSettings.
  "points.first_correct": { schema: z.enum(POINTS_CHOICES), default: "1" as boolean | string },
  // Server-side events (S03). Default OFF: nothing is written until an admin turns it on, after the privacy text says so. Not public.
  "events.enabled": { schema: z.boolean(), default: false as boolean | string },
  "events.retention_days": { schema: z.enum(EVENT_RETENTION_CHOICES), default: "90" as boolean | string },
  "site.pricing_note_ar": { schema: plain, default: PRICING_NOTE_AR as boolean | string },
  "site.pricing_note_en": { schema: plain, default: PRICING_NOTE_EN as boolean | string },
  // No digits: a price must never be typed in here (O19-10d); prices come only from the shared packages service.
  "site.free_tier_note_ar": { schema: plain.refine((s) => !/[0-9\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/.test(s), "NO_PRICE"), default: FREE_TIER_NOTE_AR as boolean | string },
  "site.registration_note_ar": { schema: plain, default: REGISTRATION_NOTE_AR as boolean | string },
  "site.registration_note_en": { schema: plain, default: REGISTRATION_NOTE_EN as boolean | string },
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue = boolean | string;
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];
export const isSettingKey = (k: unknown): k is SettingKey => typeof k === "string" && Object.hasOwn(SETTINGS, k);
const isPublicKey = (k: string) => k.startsWith("site.") || k.startsWith("feature.");
const isFeatureKey = (k: string) => k.startsWith("feature.");

type Row = { key: string; value: string; updated_at: number | null; updated_by: string | null };
/** rows: what was read; failed: true when the read failed for a reason other than a missing table. */
type Read = { rows: Row[]; failed: boolean };

const isNoSuchTable = (e: unknown) => /no such table/i.test(String((e as { message?: unknown })?.message ?? e));

function parse(key: SettingKey, raw: string | undefined): SettingValue {
  if (raw === undefined) return SETTINGS[key].default;
  try {
    const r = SETTINGS[key].schema.safeParse(JSON.parse(raw));
    return r.success ? (r.data as SettingValue) : SETTINGS[key].default;
  } catch {
    return SETTINGS[key].default;
  }
}

async function read(db: D1Database | undefined): Promise<Read> {
  if (!db) return { rows: [], failed: false };
  try {
    return { rows: (await db.prepare("SELECT key,value,updated_at,updated_by FROM settings").all<Row>()).results, failed: false };
  } catch (e) {
    // Only a missing table (migration 0009 not applied yet) means "use the defaults".
    if (isNoSuchTable(e)) return { rows: [], failed: false };
    return { rows: [], failed: true };
  }
}

/** Value of one key. On a failed read (not a missing table) a feature flag reads as false; text keys give the default. */
function valueOf(key: SettingKey, r: Read): SettingValue {
  if (r.failed && isFeatureKey(key)) return false;
  // Points fail closed too: an unknown state must never pay points an admin may have turned off (PR 65 review).
  if (r.failed && key.startsWith("points.")) return false;
  // Events fail closed as well: an unknown state must never record events an admin may have turned off.
  if (r.failed && key === "events.enabled") return false;
  return parse(key, r.rows.find((x) => x.key === key)?.value);
}

export async function getSetting<K extends SettingKey>(db: D1Database | undefined, key: K): Promise<SettingValue> {
  return valueOf(key, await read(db));
}

/** Every key with its current value, default and last change (admin view). */
export async function getAllSettings(db: D1Database | undefined) {
  const r = await read(db);
  return SETTING_KEYS.map((key) => {
    const row = r.rows.find((x) => x.key === key);
    return { key, value: valueOf(key, r), default: SETTINGS[key].default, updatedAt: row?.updated_at ?? null, updatedBy: row?.updated_by ?? null };
  });
}

/** Only site.* and feature.* keys, as a plain object. */
export async function getPublicSettings(db: D1Database | undefined): Promise<Record<string, SettingValue>> {
  const r = await read(db);
  return Object.fromEntries(SETTING_KEYS.filter(isPublicKey).map((k) => [k, valueOf(k, r)]));
}

/** True only when the flag is on. A database error other than a missing table gives false (fail closed). */
export const featureOn = async (db: D1Database | undefined, key: "feature.game_enabled" | "feature.corrections_enabled") => (await getSetting(db, key)) === true;

export type SetResult = "ok" | "UNKNOWN_KEY" | "INVALID_VALUE" | typeof AUDIT_UNAVAILABLE;

const clip = (v: SettingValue) => JSON.stringify(v).slice(0, 500);

/** Validates, then writes the value and its SETTING_CHANGED audit row in one batch. A failed audit leaves the value unchanged. */
export async function setSetting(
  db: D1Database, actor: { userId: string; role: string }, key: unknown, value: unknown, reason: string, source: string,
): Promise<SetResult> {
  if (!isSettingKey(key)) return "UNKNOWN_KEY";
  const parsed = SETTINGS[key].schema.safeParse(value);
  if (!parsed.success) return "INVALID_VALUE";
  const before = await getSetting(db, key);
  const after = parsed.data as SettingValue;
  const done = await runAudited(db, async () => [
    db.prepare("INSERT INTO settings(key,value,updated_at,updated_by) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by=excluded.updated_by")
      .bind(key, JSON.stringify(after), Date.now(), actor.userId),
    // The audit helper refuses a detail key named "key", so the setting name goes under "setting".
    await auditStatement(db, { actorId: actor.userId, actorRole: actor.role, action: "SETTING_CHANGED", targetId: key, detail: { setting: key, before: clip(before), after: clip(after) }, source, reason }),
  ]);
  return done ? "ok" : AUDIT_UNAVAILABLE;
}

/**
 * Module registry (FOUNDATION s.8). A module is listed only when its backend answers a cheap read.
 * State comes from flags: on, off or preview. No module is in preview today; the type keeps the contract.
 */
export type ModuleState = "on" | "off" | "preview";
type Module = { id: string; nameAr: string; nameEn: string; path: string; roles: ("reviewer" | "admin")[]; probe: string; flag?: "feature.corrections_enabled" };
const MODULES: Module[] = [
  { id: "users", nameAr: "المستخدمون", nameEn: "Users", path: "/admin/users", roles: ["admin"], probe: "SELECT 1 FROM users LIMIT 1" },
  { id: "editorial", nameAr: "استيراد المحتوى والمراجعة", nameEn: "Editorial import and review", path: "/admin", roles: ["reviewer", "admin"], probe: "SELECT 1 FROM content_items LIMIT 1" },
  { id: "infographics", nameAr: "طابور الإنفوجرافيك", nameEn: "Infographics queue", path: "/admin/infographics", roles: ["reviewer", "admin"], probe: "SELECT 1 FROM reviews LIMIT 1" },
  { id: "corrections", nameAr: "بلاغات التصحيح", nameEn: "Corrections inbox", path: "/admin/corrections", roles: ["reviewer", "admin"], probe: "SELECT 1 FROM audit_events LIMIT 1", flag: "feature.corrections_enabled" },
  { id: "audit", nameAr: "التحقق من سجل التدقيق", nameEn: "Audit verification", path: "/admin/settings", roles: ["admin"], probe: "SELECT 1 FROM audit_events LIMIT 1" },
  { id: "settings", nameAr: "الإعدادات", nameEn: "Settings", path: "/admin/settings", roles: ["admin"], probe: "SELECT 1 FROM settings LIMIT 1" },
];

export async function getModules(db: D1Database | undefined) {
  const out = [];
  for (const m of MODULES) {
    let healthy = false;
    try { if (db) { await db.prepare(m.probe).first(); healthy = true; } } catch { healthy = false; }
    if (!healthy) continue; // shown only if its backend works
    const state: ModuleState = m.flag && !(await featureOn(db, m.flag)) ? "off" : "on";
    out.push({ id: m.id, nameAr: m.nameAr, nameEn: m.nameEn, path: m.path, roles: m.roles, healthy, state });
  }
  return out;
}

/** Points for a first correct answer, from points.first_correct (default 1). A failed settings read gives 0 (fail closed). */
export async function firstCorrectPoints(db: D1Database | undefined): Promise<number> {
  const v = await getSetting(db, "points.first_correct");
  return (POINTS_CHOICES as readonly string[]).includes(String(v)) ? Number(v) : 0;
}
