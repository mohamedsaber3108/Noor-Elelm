import journal from "@/drizzle/meta/_journal.json";
import { getAllSettings, getModules } from "@/lib/settings";

/**
 * Admin system status (NOOR-ADM-05, matrix A14, order 019 sec 11 "system health"). Read-only and real values only:
 * every field is read now from the database or the runtime, or is null with a reason. Nothing is typed in as a result.
 * Not here on purpose: the last CI result (CI runs outside this server and leaves nothing it can read) and engine health
 * (kept per Worker instance, so it would show one instance only).
 */

/** The newest migration this build ships (drizzle/meta/_journal.json). */
export const EXPECTED_MIGRATION: string = [...journal.entries].sort((a, b) => a.idx - b.idx).at(-1)!.tag;
export const EXPECTED_MIGRATION_COUNT: number = journal.entries.length;

type Env = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The deploy commit, only when the runtime was given one (REVISION) and it looks like a git sha. */
export function revisionFrom(env: Env): string | null {
  const r = text(env.REVISION).toLowerCase();
  return /^[0-9a-f]{7,40}$/.test(r) ? r : null;
}

export const environmentFrom = (env: Env): string => text(env.APP_ENV).toLowerCase() || "production";
export const cspModeFrom = (env: Env): "enforce" | "report-only" => (text(env.CSP_MODE).toLowerCase() === "enforce" ? "enforce" : "report-only");

export type Migrations = { expected: string; expected_count: number; applied_latest: string | null; applied_count: number | null; up_to_date: boolean | null; note: string | null };

/**
 * Applied migrations from the table wrangler d1 migrations apply writes (d1_migrations: id, name, applied_at).
 * A missing table means this database was not set up by that command (tests, a fresh copy): unknown, never "up to date".
 */
export async function readMigrations(db: D1Database): Promise<Migrations> {
  const base = { expected: EXPECTED_MIGRATION, expected_count: EXPECTED_MIGRATION_COUNT };
  try {
    const rows = (await db.prepare("SELECT name FROM d1_migrations ORDER BY id").all<{ name: string }>()).results;
    const names = rows.map((r) => r.name.replace(/\.sql$/, ""));
    const latest = names.at(-1) ?? null;
    return { ...base, applied_latest: latest, applied_count: names.length, up_to_date: names.includes(EXPECTED_MIGRATION) && latest === EXPECTED_MIGRATION, note: null };
  } catch (e) {
    if (/no such table/i.test(String((e as { message?: unknown })?.message ?? e))) {
      return { ...base, applied_latest: null, applied_count: null, up_to_date: null, note: "NO_MIGRATIONS_TABLE" };
    }
    throw e;
  }
}

export async function systemStatus(db: D1Database, env: Env, now: () => number = () => performance.now()) {
  const t0 = now();
  await db.prepare("SELECT 1").first();
  const dbMs = Math.max(0, Math.round(now() - t0));
  const [migrations, settings, modules] = await Promise.all([readMigrations(db), getAllSettings(db), getModules(db)]);
  return {
    generated_at: new Date().toISOString(),
    environment: environmentFrom(env),
    revision: revisionFrom(env),
    database: { ok: true, ms: dbMs },
    migrations,
    // Switches only (true or false): the text settings are wording, not system state.
    flags: settings.filter((s) => typeof s.value === "boolean").map((s) => ({ key: s.key, on: s.value === true, is_default: s.value === s.default, updated_at: s.updatedAt })),
    modules: modules.map((m) => ({ id: m.id, name: m.nameAr, state: m.state, healthy: m.healthy })),
    security: { csp: cspModeFrom(env) },
  };
}
export type SystemStatus = Awaited<ReturnType<typeof systemStatus>>;
