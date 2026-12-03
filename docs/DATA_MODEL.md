# Data model map (S05)

Source of truth: `db/schema.ts` (Drizzle, SQLite/D1) and the migrations in `drizzle/` (0000 to 0015).
The schema declares no foreign keys. The "links to" column lists id columns that the code joins on; the code, not the database, keeps them consistent.
`tests/design-docs.test.ts` fails when a table in `db/schema.ts` or a migration file is missing from this page, or when this page names a table or migration that does not exist.

## Content and editorial

| table | holds | key columns | links to | created in |
|---|---|---|---|---|
| `source_files` | imported source files, one row per file | `id`, `sha256`, `kind`, `status` | | 0000 |
| `content_items` | lessons and articles, current revision | `id`, unique `slug`, `world`, `status`, `revision`, `ai_assisted` | `source_file_id` to `source_files.id` | 0000 (`ai_assisted` 0013) |
| `content_revisions` | every saved revision of a content item | `content_id`, `revision`, `actor_id` | `content_items.id`, `users.id` | 0001 |
| `citations` | sources cited by a content item | `source_name`, `locator`, `url`, `license`, `verified_at` | `content_items.id` | 0000 |
| `translations` | one translation per content item and locale | primary key (`content_id`, `locale`), `status` | `content_items.id` | 0000 |
| `reviews` | reviewer decisions on content | `reviewer_id`, `role`, `decision` | `content_items.id`, `users.id` | 0000 |
| `editorial_notes` | draft notes written through a confirmed admin AI proposal; always DRAFT | `target_kind`, `target_id`, `proposal_id` | `admin_ai_proposals.id`, `users.id` | 0014 |

## Learning, quiz and points

| table | holds | key columns | links to | created in |
|---|---|---|---|---|
| `quiz_questions` | questions with options, answer key and source | `id`, `level`, `status`, `source_url` | `users.id` (`reviewed_by`) | 0000 |
| `quiz_served` | single-use token for one served question | `token`, `expires_at`, `consumed_at` | `users.id`, `quiz_questions.id`, `quiz_attempts.id` | 0002 (`attempt_id` 0012) |
| `quiz_attempts` | each answer a learner sent | `user_id`, `question_id`, `correct` | `users.id`, `quiz_questions.id` | 0000 |
| `point_ledger` | points, at most one FIRST_CORRECT row per user and question | unique (`user_id`, `question_id`, `kind`), `delta` | `users.id`, `quiz_questions.id`, `quiz_attempts.id` | 0000 |
| `progress` | completed lessons | primary key (`user_id`, `lesson_id`) | `users.id`, `content_items.id` | 0000 |
| `bookmarks` | saved content | primary key (`user_id`, `content_id`) | `users.id`, `content_items.id` | 0000 |

## Rewards (store not enabled)

| table | holds | key columns | links to | created in |
|---|---|---|---|---|
| `partners` | reward partners; PENDING_CONSENT by default | `status`, `agreement_ref` | | 0000 |
| `rewards` | rewards a partner offers; DISABLED by default | `cost`, `status` | `partners.id` | 0000 |
| `redemptions` | redemption requests; no route writes it yet (O19-10b) | `status` | `users.id`, `rewards.id` | 0000 |

## Accounts and security

| table | holds | key columns | links to | created in |
|---|---|---|---|---|
| `users` | accounts; password stored as a hash | unique `email`, `role`, `suspended_at`, `staff_note` | | 0003 (`email_verified_at` 0006, `suspended_at` and `staff_note` 0011) |
| `sessions` | sign-in sessions | `expires_at`, `mfa_verified_at`, `last_seen_at` | `users.id` | 0003 (`mfa_verified_at` 0005, `last_seen_at` 0008) |
| `auth_tokens` | single-use reset and verify tokens; only the SHA-256 is stored | `kind`, `token_hash`, `expires_at`, `used_at` | `users.id` | 0006 |
| `user_mfa` | staff TOTP secret, encrypted | `user_id`, `secret_enc`, `last_step` | `users.id` | 0005 |
| `mfa_recovery_codes` | hashed recovery codes | `code_hash`, `used_at` | `users.id` | 0005 |
| `rate_limits` | fixed-window counters | `key`, `count`, `reset_at` | | 0003 |

## Admin

| table | holds | key columns | links to | created in |
|---|---|---|---|---|
| `settings` | admin settings; keys come from the registry in `lib/settings.ts`, value is JSON | `key`, `updated_by` | `users.id` | 0009 |
| `admin_requests` | admin promotion requests; one PENDING per target | `target_id`, `requested_by`, `decided_by`, `assigned_to` | `users.id` | 0010 |
| `admin_ai_proposals` | admin AI write proposals waiting for the same admin to confirm | `admin_id`, `tool`, `args_hash`, `status`, `expires_at` | `users.id` | 0014 |
| `admin_ai_usage` | one row per admin AI run, for the daily and 10-minute caps | `admin_id`, `day`, `tool` | `users.id` | 0014 |
| `events` | server-side usage events (S03): name, time, release, account id, public content id, yes or no, privacy text date. Off until `events.enabled`; counts only; erased with the account; purged after `events.retention_days` | `name`, `at`, `user_id` | `users.id` | 0015 |
| `audit_events` | append-only audit log with a hash chain | `action`, `actor_id`, `target_id`, unique `seq`, unique `prev_hash`, `hash` | `users.id` | 0000 (chain 0007) |

## Migrations

| file | what it does |
|---|---|
| `0000_crazy_doctor_doom.sql` | first tables: content, quiz, points, rewards, audit |
| `0001_spotty_charles_xavier.sql` | `content_revisions` |
| `0002_redundant_puma.sql` | `quiz_served` |
| `0003_auth.sql` | `users`, `sessions`, `rate_limits` |
| `0004_indexes.sql` | indexes only |
| `0005_staff_mfa.sql` | `user_mfa`, `mfa_recovery_codes`, `sessions.mfa_verified_at` |
| `0006_email_tokens.sql` | `auth_tokens`, `users.email_verified_at` |
| `0007_audit_chain.sql` | hash-chain columns on `audit_events` |
| `0008_session_limits.sql` | `sessions.last_seen_at` |
| `0009_settings.sql` | `settings` |
| `0010_admin_requests.sql` | `admin_requests` |
| `0011_user_suspend.sql` | `users.suspended_at`, `users.staff_note` |
| `0012_quiz_attempt_link.sql` | `quiz_served.attempt_id` |
| `0013_content_ai_assisted.sql` | `ai_assisted` on content |
| `0014_admin_ai_proposals.sql` | `admin_ai_proposals`, `admin_ai_usage`, `editorial_notes` |
| `0015_events.sql` | `events` |
