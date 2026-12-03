# Server-side events table: design note (S03, step 1 of 2)

Status: proposal, doc only. The migration PR (step 2) goes to the 3 judges after this note is cleared. Defaults below are marked "default taken, owner may change".

Matrix row S03: a minimal server-side event table (name, time, version, no PII, consent). Rejected already: PostHog, ClickHouse, any client-side tracking. Nothing in the browser sends anything; no script, no cookie, no pixel.

## What it is for

Three questions the admin KPI page cannot answer today: how many signed-in learners answered a quiz this week, how many finished a lesson, and which app version a day's events came from. Counts only. Nobody reads a single learner's trail.

## The table

New migration `0015_events.sql`, additive. It creates one table and two indexes. It does not alter, rename or copy any existing table.

| column | type | what it holds |
|---|---|---|
| `id` | text, primary key | random id made by the server |
| `name` | text, not null | one of a fixed list (below), checked in code before the insert |
| `at` | integer, not null | milliseconds since epoch, server clock |
| `version` | text, not null | short commit sha of the running release, or `unknown` |
| `user_id` | text, not null | the signed-in account that did the thing (the only identifier) |
| `ref` | text | a public content or question id (for example a lesson id); never user text |
| `ok` | integer | 1 or 0 where a yes or no makes sense (quiz answer correct), else null |
| `consent` | text, not null | the privacy text date in force when it was written (`PRIVACY_UPDATED_AR`) |

Indexes: `(name, at)` for the counts, `(user_id)` for erase.

Names (fixed list, default taken, owner may change): `QUIZ_ANSWERED`, `LESSON_COMPLETED`, `BOOKMARK_ADDED`, `CORRECTION_SENT`. Each is written by server code that already runs for that action; no new route is called by the browser.

## What is stored, and what is not

Stored: the columns above and nothing else.

Limits: old rows are purged only when a new event is written, so turning `events.enabled` off keeps old rows until they are erased with the user or the setting is turned on again. Counts for groups under 5 are not shown. Backups are not part of erase and expire on their own cycle.

Not stored, ever: IP address, user agent, email, display name, any text a person typed, question or answer content, URL or referrer, device, location, cookies, anything about a visitor who is not signed in. A visitor who is not signed in writes no event at all. No child accounts exist, so none are covered.

## Consent

Events are off until an admin turns on the setting `events.enabled` (default off, in the audited settings registry). Turning it on in production needs the privacy text to say so first; the migration PR adds that sentence to `lib/privacy-text.ts` and the privacy-text test ties it to the code. Each row records the privacy text date it was written under, so a later change to the text can be matched to the rows written before it.

## Retention (default 90 days, owner may change)

Rows older than 90 days are deleted. The write path runs `DELETE FROM events WHERE at < ?` at most once an hour, guarded by one `rate_limits` row, so no scheduler is needed. The retention days live in the setting `events.retention_days` (allowed values 30, 60, 90; default 90).

## Erase

`events` is added to `ERASE_TABLES` in `lib/erase-user.ts`, so deleting an account (by the person or by an admin on their request) deletes their events too. This is stronger than the audit log, which keeps account ids and IPs after deletion.

## Who can read it

Only holders of `audit.read`. Today that is the `admin` role alone: the editorial roles do not hold it (see `EDITORIAL` in `lib/rbac.ts`). The read route returns counts per name per day and per version, never rows and never a user id. A denied call writes an `ADMIN_DENIED` audit row like the other admin routes. Turning the setting on or off, or changing retention, is a `SETTING_CHANGED` audit row.

## What step 2 will contain

1. `drizzle/0015_events.sql` and the `db/schema.ts` table.
2. `lib/events.ts`: `recordEvent(db, name, userId, ref?, ok?)`, which does nothing while the setting is off and never throws into the caller.
3. Four one-line calls in the existing quiz-answer, progress, bookmark and correction routes.
4. `GET /api/admin/events` (counts) and a small block on the KPI page.
5. The two settings, the privacy sentence, `events` in `ERASE_TABLES`, and tests for each.
6. A DEPLOY_BATCH entry: one new migration (0015, additive), no new env, no package. The deploy sheet for it adds a migration check.

## Open choices for the owner (all defaults taken)

- The four event names, and whether to add more later (each new name is one line and one test).
- 90 days retention.
- Counts-only read by admin.
