/**
 * Server-side events (S03, docs/EVENTS_DESIGN.md). Counts only. Stored: name, time, release, account id, a public content id,
 * a yes or no, and the privacy text date. Never stored: IP, user agent, email, name, typed text, URL, anything about a visitor
 * who is not signed in. Nothing is written while the setting events.enabled is off (the default). A failure here never reaches the caller.
 */
import { env } from "cloudflare:workers";
import { PRIVACY_UPDATED_AR } from "@/lib/privacy-text";
import { getSetting } from "@/lib/settings";
import { revisionFrom } from "@/lib/system-status";

export const EVENT_NAMES = ["QUIZ_ANSWERED", "LESSON_COMPLETED", "BOOKMARK_ADDED", "CORRECTION_SENT"] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** A group with fewer rows than this is not shown in the counts. */
export const MIN_GROUP = 5;
const PURGE_KEY = "events:purge";
const PURGE_BATCH = 500;
const PURGE_ROUNDS = 10;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** ref is a public content or question id only: short, no spaces, no URL characters. */
const REF = /^[A-Za-z0-9_.-]{1,64}$/;

export async function recordEvent(db: D1Database | undefined, name: EventName, userId: string | null | undefined, ref?: string, ok?: boolean): Promise<void> {
  try {
    if (!db || !userId || !(EVENT_NAMES as readonly string[]).includes(name)) return;
    if ((await getSetting(db, "events.enabled")) !== true) return;
    const now = Date.now();
    const version = (revisionFrom(env as unknown as Record<string, unknown>) ?? "unknown").slice(0, 12);
    await db.prepare("INSERT INTO events(id,name,at,version,user_id,ref,ok,consent) VALUES(?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), name, now, version, userId, ref && REF.test(ref) ? ref : null, ok === undefined ? null : ok ? 1 : 0, PRIVACY_UPDATED_AR).run();
    await purgeOld(db, now);
  } catch (e) {
    console.error("event not recorded", e instanceof Error ? e.message : "error"); // no row, no detail: the action itself already worked
  }
}

/** Deletes rows older than events.retention_days, at most once an hour (one rate_limits row decides who runs it). */
async function purgeOld(db: D1Database, now: number): Promise<void> {
  const claim = await db.prepare("INSERT INTO rate_limits(key,count,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,reset_at=excluded.reset_at WHERE rate_limits.reset_at<=?")
    .bind(PURGE_KEY, now + HOUR, now).run();
  if (claim.meta.changes !== 1) return;
  const days = Number(await getSetting(db, "events.retention_days"));
  const keep = [30, 60, 90].includes(days) ? days : 90;
  // In batches, so one purge never holds the database for long: up to PURGE_ROUNDS rounds of PURGE_BATCH rows; a backlog goes on at the next hour.
  for (let i = 0; i < PURGE_ROUNDS; i++) {
    const r = await db.prepare("DELETE FROM events WHERE id IN (SELECT id FROM events WHERE at < ? LIMIT ?)").bind(now - keep * DAY, PURGE_BATCH).run();
    if ((r.meta.changes ?? 0) < PURGE_BATCH) break;
  }
}

export type EventCount = { name: string; day: string; version: string; count: number };

/** Counts per name, day and release for the last `days` days. Groups under MIN_GROUP are left out and counted in hiddenGroups. Never rows, never a user id. */
export async function eventCounts(db: D1Database, days: number, now = Date.now()) {
  const rows = (await db.prepare("SELECT name, date(at/1000,'unixepoch') AS day, version, COUNT(*) AS n FROM events WHERE at >= ? GROUP BY name, day, version ORDER BY day DESC, name")
    .bind(now - days * DAY).all<{ name: string; day: string; version: string; n: number }>()).results;
  const shown: EventCount[] = rows.filter((r) => r.n >= MIN_GROUP).map((r) => ({ name: r.name, day: r.day, version: r.version, count: r.n }));
  return { days, minGroup: MIN_GROUP, counts: shown, hiddenGroups: rows.length - shown.length };
}
