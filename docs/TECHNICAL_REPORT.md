# Noor Al-Ilm: Technical Report

Noor Al-Ilm is an Arabic-first web platform for learning the Quran and Islamic knowledge from documented sources. This report describes what is built and running in production today. Work that is not yet shipped appears only in the Roadmap.

## Executive Summary

Noor Al-Ilm gives learners a structured, source-checked place to read, search, practise and track progress across Quran and Islamic topics. It gives a small editorial team the tools to review content, answer correction reports and run the site safely.

What exists today, counted from the code:

- A public learning site with 42 fixed pages and 10 page patterns (for example one page per surah, 114 in all).
- 16 knowledge "worlds" (topics such as the Prophetic biography, the Rightly-Guided Caliphs, Islamic cities and scholars) and an archive of 3,337 records with source summaries.
- A quiz game with coins, bookmarks, reading marks and correction reports.
- A staff area with 12 admin screens: editorial dashboard, content editor with revisions, question bank, corrections inbox, users, settings, audit log, learner KPIs, system status, an admin assistant and a command palette.
- Security built in from the start: staff two-step sign-in, role-based permissions (8 roles, 13 permissions), a tamper-evident audit log, step-up password checks for sensitive actions and an automated test suite of about 900 test cases.
- 89 merged pull requests, 366 commits, 16 database migrations, 40 API route files and 28 database tables.

The platform runs in production on a single Linux virtual machine with a reverse proxy, a daily backup and a one-command rollback. The public health check answers "ok" for both the application and the database.

Some features are built but deliberately not switched on: usage events, the admin assistant's model calls, payments and public sign-up. They are described honestly in the sections below. One feature, a recite-along panel, is finished on a branch and waits for a dependency to pass the project's package-age safety rule. It is listed in the Roadmap.

## System Inventory

Every number below was counted from the code on the main branch. The "How counted" column says where.

| Item | Count | How counted |
|---|---|---|
| Apps | 1 (one web app: public site, learner area and staff area, plus one worker entry point) | One package, one worker entry file |
| Screens and pages | 42 fixed pages + 10 dynamic page patterns (114 surah pages, 114 tafsir pages, 16 world pages with chapter pages, 6 mosque pages, 3 track pages, and for each of the 3,337 archive records an archive, a corrections, an infographic and a verify page) | The known-route table in the routing library. The 12 admin screens are inside the 42 |
| API endpoints | 40 route files, 56 method handlers (GET, POST, PUT, PATCH, DELETE) | Route files under the API folder; handler exports counted per file. One file (auth) serves several named actions |
| Backend modules | 51 library files in 1 folder, including 6 engine files and 3 admin-assistant files | Files under the library folder |
| Data entities | 28 tables, defined in 1 schema file | Table definitions in the schema file |
| Migrations | 16 (numbered 0000 to 0015) | Files in the migrations folder |
| Integrations | 1 live (a link to an outside recitation tool). 2 built, not switched on (mail layer, admin-assistant model calls) | Code review of the mail and assistant modules and the pricing and card components |
| Background jobs | 1 (hourly batch purge of old usage events, run inside requests when events are on) | Search for jobs and purge code |
| Scheduled tasks | 1 (daily backup, set up by the server setup script) | Server setup script |
| Automated CI checks | 1 workflow, 1 job, 4 checks (lint, type check, tests, production build) plus a locked install | The workflow file |
| Test files | 78 (75 unit and API, 3 browser) | Files under the tests and browser-test folders |
| Test cases | 900 (894 unit and API, 6 browser), counted as declared test blocks | Count of test declarations. Table-driven tests may run more |
| UI components | 37 application components + 61 UI primitives | Files under the components folder |
| User roles | 8 roles, 13 permissions | Role and permission catalogue |
| Settings | 11 fixed keys | Settings registry |
| Content | 16 knowledge worlds, 3,337 archive records, 114 surahs | Data files and worlds list |
| Merged pull requests / commits | 89 / 366 | Merge commits on main; commit count of main |

## Product Overview

**Problem.** Islamic learning material online is plentiful but uneven. Sources are often unstated, translations are unreviewed, and learners cannot tell a verified statement from a forwarded one. Small teams that want to fix this also lack tools to review, correct and audit what they publish.

**Solution.** Noor Al-Ilm separates the text from its explanation and its source. Every archive record keeps its source reference. Staff review content before it is treated as verified. Learners can report a mistake from any record, and the report goes to an inbox that staff triage and that is written to an audit trail.

**Target users.**

| User | What they want |
|---|---|
| Learner or reader | Read the Quran and topic worlds, search in Arabic, practise with quizzes, keep bookmarks |
| Family and beginner | A gentle starting path and a family page |
| Editorial staff (researcher, fact checker, language editor, scholar, publisher, reviewer) | Review and correct content, answer correction reports |
| Administrator | Manage users and roles, settings, see KPIs and system health, read the audit log |

**Main user journeys.**

1. *Read and explore.* A visitor opens the home page, picks a world or a surah, reads chapters, and uses search that ignores Arabic diacritics.
2. *Practise.* A signed-in learner takes quiz questions. Each question is served once with a single-use token, so refreshing cannot earn points twice. First correct answers earn coins by a rule an admin can set.
3. *Report a correction.* A signed-in learner flags a record. Staff triage it as open, resolved or dismissed with a note.
4. *Review content.* A staff member opens the content list, edits a draft with a revision check and records a review decision.
5. *Run the site.* An administrator signs in, passes the second step, changes a setting with a written reason, and checks the status page and the audit log.

## Feature Catalog

### Public learning site

| Feature | What it does | Value |
|---|---|---|
| Home page with intro and entry points | Introduces the platform and links to the main areas | A clear first step for new visitors |
| Knowledge worlds (16) | Topic collections, each with three themes and chapter pages | Structured learning instead of a flat list |
| Quran index and surah pages (114) | One page per surah | Complete, predictable navigation |
| Tafsir index and pages (114) | One page per surah for explanation | Keeps text and explanation apart |
| Archive (3,337 records) | Source-backed records with summaries; full text is for staff, the public gets a safe row | Verifiable content and protection of unreviewed text |
| Search | Arabic search that ignores diacritics | Finds what readers mean, not only exact spelling |
| Infographic library and verify pages | Visual items and a verify page per record | Visual learning with a link back to the source |
| Mosques (6) and learning tracks (3: beginner, family, researcher) | Place pages and guided tracks | Different entry points for different readers |
| Methodology, sources, privacy, terms, accessibility, support, institutions, pricing, rewards pages | Plain statements of how the site works | Trust and transparency |
| Recite with a partner tool | A card on the Quran page linking to an outside recitation tool, with its limits listed in Arabic and English | Useful for practice with no data sent to that tool |
| Arabic-first design, night theme, motion | Right-to-left layout, self-hosted fonts, a night theme applied from first paint, page fades that respect reduced-motion settings | Comfortable reading and accessibility |

### Learner accounts and learning tools

| Feature | What it does | Value |
|---|---|---|
| Registration, sign-in, sign-out | Email and password; registration is closed unless the operator opens it | Controlled launch |
| Password reset and email verification | Single-use links that expire | Safe recovery. Built, but no mail provider is connected yet, so no mail is sent |
| Account page | Rename, change password (revokes other sessions), delete the account | Self-service and data control |
| Quiz game | Questions served once by token; limits of 120 per hour; coins for first correct answers | Active practice. Coins are points, not money |
| Dashboard and challenges | Own coins and challenge progress | Motivation |
| Bookmarks and read marks | Saved items per learner | Continuity |
| Correction reports | Up to 5 per learner per day; can be switched off by an admin | Crowd-sourced quality control |

### Editorial module

| Feature | What it does | Value |
|---|---|---|
| Editorial dashboard | Counts of items by status | A quick view of the queue |
| Content list and editor | Edit drafts with a revision check; every revision kept; a declaration when text is AI-assisted | No lost edits, and honesty about AI help |
| Review decisions | Record approve or reject with a note, audited | A traceable review trail |
| Archive import | Batch import of up to 40 rows per call | Controlled bulk loading |
| Corrections inbox | Triage reports (open, resolved, dismissed) with a note | Closes the feedback loop |
| Visual queue and editorial CSV export | Read-only queue and a counts export with no personal data | Planning and reporting |
| Question bank | Draft, edit, retire and approve quiz questions; staff may draft, only admins approve | Quiz quality control with separation of duties |

### Administration module

| Feature | What it does | Value |
|---|---|---|
| Admin shell and command palette | Grouped navigation, consistent loading, empty and error states, and a keyboard jump to any admin screen | Fast, predictable admin work |
| Users | Change role or suspend (with password re-check and a written reason), reset another user's two-step setup, export users as CSV (re-check required), end sessions | Safe account management |
| Admin promotion requests | A second admin must approve a promotion to admin; self-approval is refused | Prevents one person granting themselves power |
| Settings | 11 fixed keys, such as feature switches, the points rule, pricing note and event retention. Each change needs a reason and writes an audit row | Operate the site without a release |
| Audit log viewer | Newest first, filters, a button to check the hash chain | Accountability |
| Learner KPIs | Aggregate learner numbers; a failed query shows an error, never fake zeros | Honest metrics |
| System status | Build id, database state, migrations, flags and modules | Quick diagnosis |
| Usage event counts | Counts of four event types; groups under 5 are hidden | Privacy-preserving analytics. Recording is off |
| Admin assistant | 3 read tools and 2 write tools. Write tools only store a proposal that the same admin must confirm | Assistance with human control. Off by default; no model is called |
| Engines panel | Lists the two built-in engines (content, permissions) and their health | A base for modular back-end features |

### Frontend inventory

**Screens by area (42 fixed pages).**

| Area | Pages | Count |
|---|---|---|
| Discover and read | home, explore, search, quran, tafsir, library, mosques, start, tracks | 9 |
| Learn and play | game, challenges, dashboard, kids, family | 5 |
| Trust and business | methodology, sources, pricing, rewards, support, privacy, terms, accessibility, institutions | 9 |
| Account and sign-in | login, register, mfa, forgot, reset, verify-email, account | 7 |
| Staff area | admin home (editorial dashboard), infographics (visual queue), corrections, users, settings, audit, editorial, KPIs, system status, assistant, questions, content | 12 |

**Dynamic page patterns (10).** World page, world chapter, surah (Quran), surah (tafsir), mosque, track, archive record, correction form for a record, infographic for a record, verify page for a record. Any other path returns a real 404 page.

**Roles and what each can do.**

| Role | Can do |
|---|---|
| Visitor (no account) | Read public pages, search, see the safe archive rows and public settings |
| Learner | Quiz game and coins, bookmarks, read marks, correction reports, own account page, delete own account |
| Researcher, fact checker, language editor, scholar, publisher, reviewer (6 editorial roles) | Same bundle of 9 permissions today: full archive text, import, edit content, read and record reviews, manage corrections, read the visual queue and the editorial dashboard, manage quiz questions |
| Admin | All 13 permissions: also manage users, manage settings, read the audit log, and approve quiz questions |

The six editorial roles hold the same permissions today. Finer separation waits for the editorial release workflow in the Roadmap.

**Main UI components.** 37 application components. They cover the page shell and navigation, the Quran and tafsir reader, the knowledge-world pages, the game, the dashboard, the account and sign-in pages, the two-step sign-in page, the trust pages, a correction form, the recitation card, and 15 admin components (shell with grouped navigation, command palette, shared loading, empty and error states, plus one component per admin screen). A shared confirmation dialog and a staff session notice are used by several screens. 61 UI primitives (dialogs, drawers, tables, tabs, forms, menus, toasts, charts and others) are present in the repository; the application components use a subset of them.

**Design system.** A set of style files (tokens, action colours, focus ring, motion tokens and motion pack, page patterns and backgrounds, home intro, dialog, accessibility floors, admin palette, recitation card) and written design documents. Tests check the tokens, focus ring, action colours, motion pack and backgrounds. Colours and spacing come from tokens, not from one-off values.

**State management.** No global state library. Pages are server rendered; components keep local state, and one shared hook reads public settings from the server. The only browser storage in use is the chosen colour theme. Sessions are server-side cookies.

**Responsiveness.** 29 media-query blocks across the style files, with width breakpoints that change grids and the header. A phone menu replaces the desktop navigation. A browser test checks that the header does not overflow. Touch targets have a 24-pixel floor.

**Localization and right-to-left.** The page shell is set to Arabic and right-to-left. The interface is Arabic only today. The language switch lists 10 languages (Arabic, English, Urdu, Indonesian, Malay, Bengali, Turkish, Hindi, Simplified Chinese, French), but only Arabic can be chosen; the other 9 are shown as disabled and labelled as not yet available. English appears as short notes on a few pages (pricing, registration note, the recitation card and the privacy text). Embedded English words use direction markers so that mixed text displays correctly.

### Backend inventory

**API endpoints by area (40 route files, 56 method handlers).**

| Area | Route files | Handlers | What it covers |
|---|---|---|---|
| Authentication | 8 | 9 | Register, sign in, sign out; two-step enrol, verify and recover; password reset request and confirm; email verification request and confirm |
| Account and session | 2 | 5 | Own account (rename, change password, delete), current user |
| Learner features | 6 | 8 | Next quiz question, answer, correction reports, user content (bookmarks, read marks), archive read, public settings |
| Health | 1 | 1 | Public health check |
| Admin | 23 | 33 | Users and export, requests for admin promotion, content list and items, import, review, corrections inbox, questions, editorial dashboard and export, visual queue, settings, audit and verify, KPIs, system status, usage events, engines, and 4 assistant routes (tools, proposals, confirm, reject) |

**Backend modules (51 library files).** Authentication and sessions; password and token handling; two-step sign-in (TOTP and recovery codes); roles and permissions; step-up checks; the audit chain and denied-action audit; settings registry; rate limiting; request ids and response headers; error formatting; Arabic text search and digit handling; the quiz bank and points rule; learner KPIs; editorial report and labels; corrections; user administration, export and erase; admin requests; the system status reader; the usage-event recorder; the mail layer; the admin assistant (registry, proposals, run limits); the engines registry and bus; and the connector layer used by the host runtime.

**Business logic worth naming.** One-time served quiz questions; a unique first-correct points rule; revision checks on content edits; second-admin approval for admin promotion; password re-check and written reason for sensitive user actions; hash-chained audit with the action in the same database batch; fail-closed feature switches; counts under 5 hidden in event reports.

**Background jobs.** 1. When usage events are on, old event rows are deleted in batches of 500, at most 10 batches per run and at most once an hour, based on the retention setting.

**Scheduled tasks.** 1. A daily backup job set up on the server. A second backup is taken before every deploy.

**Notifications.** Email: the mail layer and the reset and verification flows are built; no provider is connected, so no email is sent (built, not yet enabled). SMS: none. Push: none. In-app: toasts and state messages, a session notice for staff, and the admin status page. There is no notification inbox yet (see Roadmap).

**Files and media.** The site has no user upload. Content comes from three bundled data files (archive records, archive summaries, source topics). Media in the repository is two logo images and one favicon. The infographic library lists items by archive record. The build step checks that internal files do not reach the public bundle.

## Development Journey

The project moved through five phases. Each ended with merged, tested work.

**Phase 1: Foundation.** The site skeleton, the Arabic reading experience, the worlds and archive data, the first database schema, accounts and sessions, the first test setup and the continuous-integration pipeline. A single-server deployment path (build, backup, migrate, switch, health check, rollback) was written and proven early.

**Phase 2: Core Product.** The quiz game with one-time questions and a coin ledger, bookmarks and progress, correction reports, the editorial dashboard, the content editor with revisions, and the first role system. Search that ignores Arabic diacritics arrived here.

**Phase 3: Expansion.** The admin shell and states, learner KPIs, the system status page, the question bank, the command palette, editorial export, the engines registry, the admin assistant with its confirm-before-change flow, server-side usage events (switched off), the shared logo and a full visual refresh: brand colours, focus rings, page backgrounds, a motion pack, page transitions and a night theme.

**Phase 4: Hardening.** Staff two-step sign-in, session limits for staff, a hash-chained append-only audit log, step-up password checks, second-admin approval, role bundles in the database instead of environment lists, same-origin and origin rules on writes, request ids in logs and errors, self-hosted fonts, security headers, a build check that stops internal files from reaching the public bundle, a route inventory and an authorisation matrix test, and accessibility floors (skip link, 12-pixel text floor, 24-pixel touch targets).

**Phase 5: Production.** The release process was run against the live machine, migrations were applied in order, the health endpoint was confirmed, and a closeout pass checked every merged item against the code. Current main is live and answers health checks.

## Enhancements & Changes

**UX.** Right-to-left polish; a new home intro and clearer entry points; an information-architecture pass on navigation; a phone menu; a confirmation dialog in Arabic for risky admin actions; a coin cue; page transitions that keep the browser Back button working; a night theme with no white flash; motion that follows the reduced-motion setting.

**Performance.** Fonts bundled with the site instead of fetched from outside; gzip compression at the proxy; a 30-second public cache for public settings; private responses never cached by shared caches; a 1 MB cap on request bodies.

**Security.** Registration closed by default; two-step sign-in for staff; session expiry for staff (30 minutes idle, 8 hours absolute); a new session id after the second step; passwords hashed with PBKDF2 (SHA-256, 100,000 iterations); one-time recovery codes; a per-IP and per-account rate limit; denied and failed attempts audited with a cap per actor; security headers; a content security policy in report-only mode; the removal of the old environment-variable reviewer list so that only database roles grant access.

**Data.** 16 additive migrations. The audit table gained a hash chain with triggers that block updates and deletes. A one-time served-question table makes a quiz answer count once. An erase-with-account path removes a learner's data. A fixed settings registry replaced free-form keys.

**Integrations.** A link-out card to an outside recitation tool, with no data sent. A mail layer that is ready for a provider but has none connected.

**Ops.** A single deploy script with automatic rollback on a failed health check; a daily backup plus one before every deploy, kept 14 days; a status page that shows the running build; the deploy script refreshes itself at the end of each release.

## Architecture

The application is a server-rendered React web app built with a Vite-based Next.js-compatible framework. It runs in the same worker runtime used by a major edge platform, hosted locally on one Linux machine behind a reverse proxy. The database is SQLite through the edge platform's D1 interface, stored as a local file outside the release folder.

```mermaid
flowchart LR
  U[Browser] -->|HTTPS| P[Reverse proxy]
  P --> W[Worker runtime<br/>managed by systemd]
  W --> R[Page renderer<br/>React server rendering]
  W --> A[API routes<br/>40 route files]
  A --> Z[Auth, roles, step-up,<br/>audit, settings]
  A --> E[Engines and<br/>admin assistant]
  Z --> D[(SQLite D1<br/>28 tables)]
  E --> D
  R --> S[Static data<br/>archive, worlds]
  B[Daily backup job] --> D
  C[CI: lint, types,<br/>tests, build] -.-> G[Release script on server]
  G --> W
```

**How the pieces connect.**

- The worker entry point wraps every request: it assigns a request id, caps the body size, and adds security headers to every response.
- Page routes are resolved by a known-route table, so unknown paths return a real 404.
- API routes check the session, the role and permission, the same-origin rule on writes, rate limits and (for admin routes) the second sign-in step. Writes and their audit rows go in one database batch, so an action without its audit row cannot be committed.
- The engines layer is a small registry with an event bus. Two engines are registered (content and permissions). A failing engine reports a short error code into its own health and does not stop the others.
- The admin assistant calls a tool registry. Read tools return counts and ids only. Write tools store a proposal with a hash of the arguments; the same admin must confirm it once, before it expires.

## Technology Stack

| Technology | Why it fits |
|---|---|
| TypeScript 5.9 | Types catch errors early in a security-sensitive code base |
| React 19 and a Next.js-compatible framework on Vite | Server rendering for fast first paint and a familiar component model |
| Worker runtime (workerd, run with Wrangler) | One runtime for local, test and production, and an easy path to an edge host later |
| SQLite through the D1 interface, Drizzle ORM and generated migrations | Simple, reliable, easy to back up; typed queries and versioned schema |
| Zod | Validates every input at the trust boundary |
| Tailwind CSS 4, a UI primitives set, Lucide icons | Consistent, accessible components and a token-based design system |
| Self-hosted Arabic and Latin fonts | No third-party font calls, better privacy and speed |
| Web Crypto (PBKDF2, SHA-256, AES-GCM) | Strong primitives built into the runtime, no extra cryptography package |
| Vitest with happy-dom | Fast API, logic and DOM tests that run in CI |
| Playwright | Browser tests for accessibility and layout |
| ESLint and the TypeScript compiler | Automated checks on every change |
| pnpm with a locked file | Reproducible installs |
| nginx, systemd, SQLite backup tooling | Standard, well-understood hosting parts |

## Infrastructure & Deployment

**Hosting model.** One Linux virtual machine on a major cloud provider. A reverse proxy terminates HTTPS and forwards to the application, which runs as a systemd service under its own unprivileged user. Certificates renew automatically.

**Containers.** None. The application runs directly as a service. This keeps the set of moving parts small.

**Releases.** Each release is built into its own folder from the server's copy of the code. The last three releases are kept. A symlink points to the live one. The database is never inside a release folder.

**CI/CD.** One workflow with one job, run on every pull request and on every push to main (read-only permissions, 15-minute limit, older runs on the same pull request cancelled). Its steps, in order: install from the locked file, lint, the TypeScript check, the full test suite, and a production build. The release step is separate and manual. Deployment is a deliberate, owner-run step: the release script builds, stops the service, takes a backup, applies pending migrations, switches the symlink, starts the service and checks health.

**Environments.** Local development and test run on the same runtime as production. There is one production environment; no separate staging machine exists yet (see Technical Risks).

**Backups.** A daily backup job and a backup before every deploy. SQLite's online backup is used and files are compressed. Backups are kept for 14 days on the same machine. A documented restore procedure exists.

**Rollback.** One command switches back to the previous release and re-checks health. If a new release fails its health check, the script restores the previous release on its own.

**Security scanning.** None runs in CI today: no dependency scan, no secret scan, no image scan. A build-output check blocks internal files from the public bundle. Dependency age is limited by a seven-day minimum release-age rule in the package manager settings. Scans are in the Roadmap.

**Logging.** Request ids on every response and in error bodies; the service log is kept by systemd, and the backup job writes its own log.

**Monitoring.** A public health endpoint (returns "ok" or "degraded" and nothing more), an admin status page with build id and migration state, request ids on every response and log line. There is no external uptime monitor or alerting yet.

## Data Model Overview

The database has 28 tables, created by 16 migrations.

| Area | Main tables | Role |
|---|---|---|
| Content | source files, content items, content revisions, citations, translations, reviews, editorial notes | Source-backed content with revision history, translation status, review decisions and AI-assisted notes |
| Learning | quiz questions, quiz attempts, quiz served, point ledger, progress, bookmarks | Questions, one-time serving, a unique-per-question point rule, learner progress |
| Identity | users, sessions, auth tokens, user MFA, MFA recovery codes | Accounts, sessions, two-step setup and single-use tokens |
| Administration | audit events, settings, rate limits, admin requests, admin AI proposals, admin AI usage, events | Hash-chained audit, fixed settings, throttling, second-admin approval, assistant proposals and usage, optional usage events |
| Reserved for later | partners, rewards, redemptions | Created for a future rewards feature; not used by any live screen |

**Key relationships.** A content item has many revisions, citations, translations and reviews. A quiz question has many attempts; a served-question token ties one answer to one attempt; the point ledger holds at most one first-correct entry per learner and question. Every sensitive admin action points to one audit row written in the same batch. An admin request links a requester, a candidate and an approver.

## Integrations & Third-party Services

The platform is intentionally light on external services. The count of live outside integrations is one.

| Integration | State | Notes |
|---|---|---|
| Outside recitation tool | Live, link only | A card on the Quran page opens it in a new tab. No script, no frame, no data sent, no referrer |
| Mail provider | Built, not switched on | The mail layer, reset and verification flows exist. No provider is connected, so no mail is sent |
| AI model provider | Built, not switched on | The assistant has tools and a confirm flow, but model calls are off and no provider key is set |
| Payments | Not built | The site shows a "no payments now" note. No price is typed in the front end |
| Edge hosting | Supported, not used | The same build can run on an edge platform if needed |

## Security & Data Protection

**Authentication.** Passwords are hashed with PBKDF2 (SHA-256, 100,000 iterations, per-user salt). Sessions are cookie-based and become secure-only behind HTTPS. Sign-in, registration, reset and verification are rate limited by IP and by account.

**Two-step sign-in for staff.** Staff use a 6-digit authenticator code. The secret is encrypted at rest with AES-GCM using a key that is supplied by the operator and never stored in the code. Codes have a replay guard. Ten single-use recovery codes are stored as salted hashes. A successful second step issues a new session id.

**Roles and permissions.** 8 roles (learner, six editorial roles, admin) and 13 permissions. Only the database role grants access. An unknown role holds nothing. Only admins can approve quiz questions.

**Sensitive actions.** Role changes, suspension and user export require the person to type their password again and give a written reason of 10 to 300 characters. Five wrong tries in 15 minutes lock the action. Promotion to admin needs a second admin.

**Audit.** Each admin action writes a row with sequence number, previous hash and its own SHA-256 in the same batch as the action. Database triggers refuse updates and deletes. An admin can run a verifier. Secret-looking keys are blanked when read. The log does not defend against someone who controls the whole database file, because an off-machine copy is not built (see Technical Risks).

**Transport and browser protection.** HSTS, no-sniff, frame and referrer policies, a restricted permissions policy (camera, microphone and location off), a content security policy in report-only mode, and noindex plus no-store on private pages. A same-origin check blocks cross-site writes.

**Data handling.** Usage events, if turned on, store only a name, time, release, account id, a public content id and a yes or no. They never store IP address, browser details, email, typed text or visitor data. Event rows are deleted after 30, 60 or 90 days. Deleting an account removes the learner's rows. Public APIs return only allow-listed settings.

**Secrets and scanning.** No secrets are in the repository. The deploy documentation names settings by name only. A build check scans the public bundle for internal files. A history secret scan was done on paper; automated dependency and secret scanning in CI is not built yet (see Roadmap).

## Performance & Scalability

- Pages are server rendered, with static data (archive, worlds) loaded from bundled files, so most reads need no database call.
- Fonts are bundled, the proxy compresses text responses, and public settings are cached for 30 seconds.
- Indexes exist on the busiest lookups (audit by action and time, quiz attempts by user and time, served questions by user and time).
- Request bodies are capped at 1 MB. Rate limits protect login, quiz and report endpoints.
- The usage-event purge runs in small batches at most once an hour, so cleanup never holds the database for long.
- Expected capacity: a single machine with a local SQLite file suits a small to medium audience. No load test results are recorded in the repository, so this report gives no throughput number.
- Scaling path: the same build can run on an edge platform with a hosted database. Moving from a local file to that database is a hosting change, not a rewrite.

## Quality & Engineering Practices

**Automated tests.** 75 Vitest files hold about 890 declared test cases (some are table-driven and run more). 3 Playwright files hold 6 browser tests. The suite covers authentication, two-step sign-in, sessions, roles, the audit chain, step-up, quiz idempotency, settings, user suspend, export and erase, response headers, request ids, Arabic search, motion and accessibility rules, and an authorisation matrix over every route.

**Route inventory.** A checked-in inventory lists each route with its auth rule, permission, whether MFA is needed, whether writes need the same origin, and whether it is rate limited. Tests compare it with the code.

**Automated checks.** On each change: lint, TypeScript, tests and a production build run in CI. A separate build-exposure check scans the output.

**The gate.** A change merges only with green CI and a review. Anything that touches users, admin screens, money or data also needs three independent judges (security and data, engineering, product and UX) to accept it, and a tester run for visible changes. PR heads stay unchanged while judges read them, and main is merged into a branch before merging so CI runs on the real base.

**Small changes.** Pull requests are kept small, with one visible change, tests and a note of what changes on screen. Each deploy has a written sheet with a backup first, a health check and an undo step.

## Scale of the Work

| Measure | Count |
|---|---|
| Merged pull requests | 89 |
| Commits | 366 |
| Database migrations | 16 |
| Database tables | 28 |
| API route files | 40 |
| Page routes (fixed plus patterns) | 42 + 10 |
| Admin screens | 12 |
| Application components (excluding UI primitives) | 37 |
| Vitest files / Playwright files | 75 / 3 |
| Declared test cases | about 900 |
| Roles / permissions | 8 / 13 |

This is a substantial build for its size. Most of the effort sits in the parts that cannot be seen: the permission model, the tamper-evident audit trail, two-step sign-in, one-time quiz serving, safe migrations, and a release process with backup, health check and rollback. The test suite checks that those controls hold on every change, and each merged pull request passed review before it reached main.

## Key Facts at a Glance

| Fact | Value |
|---|---|
| Merged pull requests | 89 |
| Commits | 366 |
| Migrations | 16 |
| Tables | 28 |
| API route files | 40 |
| Fixed pages / page patterns | 42 / 10 |
| Knowledge worlds | 16 |
| Archive records | 3,337 |
| Surah pages | 114 |
| Admin screens | 12 |
| Roles / permissions | 8 / 13 |
| Admin assistant tools | 5 (3 read, 2 write) |
| Settings keys | 11 |
| Test files (unit and browser) | 78 |
| Declared test cases | about 900 |
| Outside integrations live | 1 (link-out only) |
| Hosting | One Linux virtual machine, reverse proxy, systemd |
| Backup retention | 14 days on the machine |
| Health check | Public, answers ok for app and database |

## Current Status

**Production**, with a small, controlled audience. The core site, quiz, staff area, security controls and release process are live and the health check passes. Staff screens need a staff account with two-step sign-in.

Honest line: it is a production-ready core with several features built and deliberately switched off (usage events, model calls, payments, mail, open registration), and a number of visual and signed-in admin checks still waiting for a person's eye check.

Built, not switched on:

| Feature | State |
|---|---|
| Open registration | Closed by default |
| Usage events | Built; recording off |
| Admin assistant model calls | Built; off, no provider key |
| Mail for reset and verification | Built; no provider connected |
| Payments and rewards | Not enabled; rewards tables reserved |
| Content security policy | Report-only, not enforced |

## Roadmap

Next steps, in priority order, from the closeout list.

1. **Owner eye checks of the live site** (Arabic font, dialog, phone menu, page fade, privacy text) and a signed-in look at the new admin pages. Confirm that usage events show as off in settings.
2. **Recite-along panel.** Finished on its own branch behind a flag that is off. It waits for its audio package to pass the 7-day package-age rule. After that, main is merged in, exact versions are pinned and a pull request is opened.
3. **Accessibility slice 2b.** Automated accessibility checks in CI, right-to-left screenshots and a screen-reader pass by a person. Needs a browser on the build host and a CI workflow permission.
4. **Practice and learning paths.** Practice mode, challenges, learning paths, progress-keeping revisions, guided simulation and lesson quality checks. Content waits for approved sources and a scholar reviewer.
5. **Source registry and content metadata**, needed before any Quran, hadith or tafsir import.
6. **Security follow-ups.** Audit row on rate-limit hits, step-up for MFA reset and ending sessions, atomic last-admin promotion, login timing, CI dependency and secret scans.
7. **Operations.** Off-machine backups with a tested restore, uptime monitoring and alerts, branch protection on main, a legal notice.
8. **Owner decisions.** Editorial release workflow (a named scholarly board), licensed Quran text and display font, mail provider, payment provider, model provider and cost cap, turning usage events on.
9. **Later.** Permissions catalogue with timed grants, alert inbox, scheduled publishing, a PWA shell, learner home and mastery table, shared design kits.

## Technical Risks & Debt

- **Single machine.** One server is one point of failure. Backups sit on the same machine; there is no off-machine copy and no tested restore drill yet.
- **Audit log trust boundary.** The hash chain detects edits by app users, but a person with full database file access could rewrite it. An off-machine copy would close this.
- **Content security policy is report-only** and allows inline scripts, because the renderer writes inline bootstrap scripts without a per-request nonce. Moving to nonces depends on the framework.
- **Young framework dependency.** The rendering layer is a beta-stage framework. Runtime and framework upgrades need care and owner notice.
- **No staging machine** and no automated browser journeys in CI. Many signed-in admin screens were verified by tests and code review, not by a person on the live site.
- **No load test** and no external monitoring or alerting.
- **Local file database.** Fine for the current scale; a hosted database is the next step for growth.
- **Password hashing cost** is capped at 100,000 iterations by the runtime's crypto limit.
- **Content depth.** Verified content depends on scholar reviewers and licences that are owner decisions. The tooling is ready ahead of the content.
- **Documentation drift.** A few plan files and one deployment guide still describe earlier states (for example, fonts) and need a refresh.
