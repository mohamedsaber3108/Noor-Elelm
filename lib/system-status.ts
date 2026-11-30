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

/**
 * The deploy commit of the running build: BUILD_REVISION, which vite.config.ts takes at build time from the REVISION file
 * deploy/ec2/deploy.sh writes into each release before building. Never read from a hand-set env value. No file: unknown.
 */
export function revisionFrom(env: Env): string | null {
  const r = text(env.BUILD_REVISION).toLowerCase();
  return /^[0-9a-f]{7,40}$/.test(r) ? r : null;
}

/** APP_ENV mapped to a fixed set; anything else is "other", so a raw value is never echoed to the page. */
export const ENVIRONMENTS = ["production", "staging", "development", "test", "preview"] as const;
export type Environment = (typeof ENVIRONMENTS)[number] | "other";
export const environmentFrom = (env: Env): Environment => {
  const e = text(env.APP_ENV).toLowerCase() || "production";
  return (ENVIRONMENTS as readonly string[]).includes(e) ? (e as Environment) : "other";
};
export const cspModeFrom = (env: Env): "enforce" | "report-only" => (text(env.CSP_MODE).toLowerCase() === "enforce" ? "enforce" : "report-only");

/** up_to_date: the newest applied is the newest shipped. behind: this build ships one not applied yet. ahead: the database has one newer than this build (after a rollback). */
export type MigrationState = "up_to_date" | "behind" | "ahead" | "unknown";
export type Migrations = { expected: string; expected_count: number; applied_latest: string | null; applied_count: number | null; state: MigrationState; note: string | null };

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
    const state: MigrationState = latest === EXPECTED_MIGRATION ? "up_to_date" : names.includes(EXPECTED_MIGRATION) ? "ahead" : "behind";
    return { ...base, applied_latest: latest, applied_count: names.length, state, note: null };
  } catch (e) {
    if (/no such table/i.test(String((e as { message?: unknown })?.message ?? e))) {
      return { ...base, applied_latest: null, applied_count: null, state: "unknown", note: "NO_MIGRATIONS_TABLE" };
    }
    throw e;
  }
}

/** True when the settings table answers, or does not exist yet (defaults apply). False on any other read failure. */
async function canReadSettings(db: D1Database): Promise<boolean> {
  // Same columns lib/settings.ts reads, so this fails exactly when getAllSettings falls back.
  try { await db.prepare("SELECT key,value,updated_at,updated_by FROM settings LIMIT 1").first(); return true; }
  catch (e) { return /no such table/i.test(String((e as { message?: unknown })?.message ?? e)); }
}

export async function systemStatus(db: D1Database, env: Env, now: () => number = () => performance.now()) {
  const t0 = now();
  await db.prepare("SELECT 1").first();
  const dbMs = Math.max(0, Math.round(now() - t0));
  const [migrations, settings, modules, settingsReadable] = await Promise.all([readMigrations(db), getAllSettings(db), getModules(db), canReadSettings(db)]);
  return {
    generated_at: new Date().toISOString(),
    environment: environmentFrom(env),
    revision: revisionFrom(env),
    database: { ms_approx: dbMs },
    migrations,
    // Switches only (true or false): the text settings are wording, not system state.
    // When the settings table cannot be read, getAllSettings reports switches as off; that would be a made-up value, so it is null (unknown) here.
    flags: settings.filter((s) => typeof s.default === "boolean").map((s) => settingsReadable
      ? { key: s.key, on: s.value === true, is_default: s.value === s.default, updated_at: s.updatedAt }
      : { key: s.key, on: null, is_default: null, updated_at: null }),
    modules: modules.map((m) => ({ id: m.id, name: m.nameAr, state: m.state, healthy: m.healthy })),
    security: { csp: cspModeFrom(env) },
  };
}
export type SystemStatus = Awaited<ReturnType<typeof systemStatus>>;
