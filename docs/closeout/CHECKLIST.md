# Noor closeout checklist, 2026-12-05

| Item | Value |
|---|---|
| Live sha | `152f55b469859a741f315798743381e9f0599658` |
| Live evidence | Owner deployed it with `noor-deploy` on 2026-12-04 21:34 UTC. Server output: REVISION `152f55b...`, local `/api/health` RESULT 200, service active, migration `0015_events` applied, `events` table exists. Public checks by chat-3 (2026-12-05 14:06 UTC): `/api/health` gives 200 `{"status":"ok","db":"ok"}`; the privacy page shows the section "أحداث الاستخدام". |
| origin/main | `2b4ec28` (pass 1 docs-only closeout merge, per chat-3) on top of `152f55b469859a741f315798743381e9f0599658`. Code on main equals live `152f55b`; the extra commit only adds `docs/closeout`. Every code merge below is an ancestor of `152f55b` (checked in pass 2 with the first-parent merge list). |
| Undo sha | `7c10ec7` |
| Date | 2026-12-05 |
| Sources | `git log --merges --first-parent origin/main`, `.usam-ops/plan/PRS.md`, `DEPLOY_BATCH.md`, status folder matrix parts 1 to 3, `DEPLOY_AUDIT_2026-12-04.md`, `CHANGELOG_SINCE_START.md`, sheets `DEPLOY_NOW_152f55b_part1-3.md`. |

## How to read the marks

- Requested: ✅ asked for. ★ means asked or started in the last week (since 2026-11-27).
- Built / Merged: ✅ has a PR and a merge sha in Notes.
- Deployed: ✅ because the merge is on main and live equals main (152f55b).
- Verified live: ✅ only where chat-3 or the owner ran a check that matches the claim (list below). ❓ means no check was run on that claim. The owner's eye check on the screen is still pending for all visual rows.
- ❌ means not done. ❓ with a reason means unclear.

Live checks that exist (the only basis for Verified live ✅):
- Owner on server, 2026-12-04: REVISION is 152f55b, local health 200, service active, migration 0015 applied, `events` table present.
- chat-3, 2026-12-05 14:06 UTC: public `/api/health` 200 with db ok; privacy page shows "أحداث الاستخدام".
- chat-3, 2026-12-04: `/`, `/quran`, `/pricing`, `/privacy`, `/library` give 200. `/api/admin/kpis` and `/api/admin/events` give 403 signed out. CSP has no Google fonts. Permissions-Policy has `microphone=()`.

## Features

| Feature | Requested | Built | Merged to main | Deployed | Verified live | Notes |
|---|---|---|---|---|---|---|
| Deploy of main to the server | ✅ ★ | ✅ | ✅ | ✅ | ✅ | Live 152f55b = main. Owner server output and chat-3 health check above. |
| Health endpoint with sha and db check (SE10) | ✅ | ✅ | ✅ | ✅ | ✅ | `app/api/health/route.ts` on main; shipped with the status page work (#53 `e8756c5`). Public `/api/health` 200 `{"status":"ok","db":"ok"}`. |
| Events table, admin event counts, privacy sentence (S03) ★ | ✅ ★ | ✅ | ✅ | ✅ | ✅ | #85 `60ca7ff` (design), #86 `c43eb7a` (migration 0015, admin counts, erase with account), #87 `152f55b` (lows). Table exists on server; privacy section seen. Flag `events.enabled` stays OFF, so recording was not exercised. |
| Security headers, robots, build exposure check (U3-35) | ✅ | ✅ | ✅ | ✅ | ✅ | #37 `378b25c`. chat-3 saw `microphone=()` and a CSP with no Google fonts. CSP is Report-Only. |
| Fonts self-hosted, no remote font calls (F07) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #57 `728812d`, #60 `20f26da`. The CSP is Report-Only, so a CSP without Google fonts does not prove no remote font call. No network check of fonts was run. Font look on screen not checked. |
| Admin APIs closed when signed out (authz matrix, U3-44) | ✅ | ✅ | ✅ | ✅ | ✅ | #33 `8115578` (routes inventory, authz matrix, route smoke). `/api/admin/kpis` and `/api/admin/events` give 403 signed out. Signed-in roles not checked live. |
| Public pages answer (home, Quran, pricing, privacy, library) | ✅ | ✅ | ✅ | ✅ | ✅ | All 200 on 2026-12-04 (chat-3). Page content was not read, only the code. |
| Privacy and consent texts in one catalogue (S04) ★ | ✅ ★ | ✅ | ✅ | ✅ | ✅ | #66 `d19fc7e`; events sentence #86/#87. Privacy page shows the events section (chat-3). |
| Editorial dashboard (A01) | ✅ | ✅ | ✅ | ✅ | ❓ | #16 `917415f`. No signed-in check was run. |
| Admin settings, flags, kill switch (A02) | ✅ | ✅ | ✅ | ✅ | ❓ | #14 `1f14754`. Owner has not reported that `events.enabled` shows OFF in admin. |
| Hash-chained audit log and viewer (A03, A04) | ✅ | ✅ | ✅ | ✅ | ❓ | #9 `bc37c54`, #15 `c1d086c`. |
| Editorial roles, step-up, second admin approval (A05, A06) | ✅ | ✅ | ✅ | ✅ | ❓ | #17 `9cf555c`, #18 `3da2124`, #19 `38491b9`, #20 `2cef31e`. |
| Suspend, export, erase accounts (A07 to A09) | ✅ | ✅ | ✅ | ✅ | ❓ | #22 `d8288ba`, #23 `aeb9cb2`, #41 `9db8dbc` (#24 closed, replaced by #41). |
| Admin shell and states (A10) | ✅ | ✅ | ✅ | ✅ | ❓ | #27 `75eedac`. |
| Learner KPIs (A11) | ✅ | ✅ | ✅ | ✅ | ❓ | #29 `7de80fc`. Only the signed-out 403 was checked. |
| Question bank and content admin (A12, A13) | ✅ | ✅ | ✅ | ✅ | ❓ | #35 `a243d81`, #36 `ab96070`, #40 `b44939b`; render tests #76 `38eb011`. |
| System status page with build id (A14) | ✅ | ✅ | ✅ | ✅ | ❓ | #53 `e8756c5`, #54 `36c6ef3`, #55 `aa31be8`. Needs a signed-in look. |
| Ctrl+K admin jump (A15) | ✅ | ✅ | ✅ | ✅ | ❓ | #46 `6fe1d36`, #47 `2c627ea`. |
| Editorial CSV export (A16) | ✅ | ✅ | ✅ | ✅ | ❓ | #56 `4a3501f`, #58 `9931014`. |
| Correction reports triage (O19-11i) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #64 `cfa8cca`. Owner eye check "admin corrections status" was pending on 2026-12-02. |
| Points rule in admin settings (O19-10a) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #65 `2c99d3d`. |
| Arabic confirm dialog in admin (S02 slice 1) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #78 `da8ae9f`, #80 `74d0253`, #81 `3734aee`, #82 `354b1b8` (tests). Toast and tabs skipped on purpose (no caller). |
| Admin AI read tools, propose then confirm | ✅ | ✅ | ✅ | ✅ | ❓ | #31 `415bed3`, #39 `d2b37ea`. Kill switch off; `ADMIN_AI_ENABLED` unset. No model is called. |
| Engines registry (ENG-01) | ✅ | ✅ | ✅ | ✅ | ❓ | #28 `1af778d`. |
| Browser Back fix (F01) | ✅ | ✅ | ✅ | ✅ | ❓ | #26 `915250c`. |
| Arabic-only language switch, no tight Arabic spacing (F11) | ✅ | ✅ | ✅ | ✅ | ❓ | #25 `8d4c25c`. |
| Pricing shows no unsourced price (F12, O19-10d) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #6 `b04874f`, #67 `00ee983`. `/pricing` gave 200; the text was not read. |
| USAM logo and phone header (UI-01) | ✅ | ✅ | ✅ | ✅ | ❓ | #30 `293e233`, #32 `1bac4b8`. |
| Brand colours, focus ring, page backgrounds (F02) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #48 `1af0d9b`, #49 `2bcd4da`, #70 `4691c3f`, #79 `3dca473`. |
| Motion pack: page fade, dialog, phone menu, coin cue (F03) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #42 `0be5269`, #43 `70696af`, #81 `3734aee`, #83 `3cc3810`. Reduced motion covered by tests only. |
| Page transitions, Back still works (F04) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #62 `c0e0061`. |
| Home intro and reader paths (F05) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #45 `f605af7`, #74 `5fa3d61`. Reference site: none (Q10 default taken, own design). |
| Geometric background pattern (F06) | ✅ | ✅ | ✅ | ✅ | ❓ | #44 `76ad9d4`. |
| Information architecture and nav entry points (F09) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #71 `da17cba`, #73 `7403bc0`. |
| Accessibility slices: skip link, Esc, 12px floor, 24px targets (F10) ★ | ✅ ★ | ✅ slice 1 and 2a | ✅ | ✅ | ❓ | #61 `28f9078`, #75 `7c10ec7`, #77 `9313f30`, #84 `a534b7f`. Slice 2b (axe in CI, RTL screenshots, person screen-reader pass) not built, see REMAINING. |
| Night theme from first paint (F13) | ✅ | ✅ | ✅ | ✅ | ❓ | #50 `73ebac7`, #51 `762702e` (script hash). |
| Recite with Tilawa link-out card (F18 A) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #59 `a1f4084`, #63 `c847ad2`. `/quran` gave 200; the card was not read. Eye check pending since 2026-12-02. |
| Recite-along panel on device (F18 C1) ★ | ✅ ★ | ✅ on branch | ❌ | ❌ | ❌ | Branch `noor/fe-recite-along-c1`, no PR. Waits for `@tilawa/core` 2.0.0 (7-day rule, 2026-12-07 18:13 UTC). Flag `RECITE_ALONG_ENABLED` off. |
| Arabic search ignores diacritics (FE07) | ✅ | ✅ | ✅ | ✅ | ❓ | #21 `016027a`. |
| Registration closed, staff MFA, reset, same-origin, origin rule, session limits, patches (SE01 to SE07) | ✅ | ✅ | ✅ | ✅ | ❓ | #2 `5487cdb`, #3 `314c552`, #4 `c10c0ad`, #5 `51805af`, #8 `8ee92e4`, #10 `6841e73`, #11 `f7fb692`. |
| Request id in logs, audit rows and errors (U3-27) | ✅ | ✅ | ✅ | ✅ | ❓ | #38 `03c675b`. |
| Quiz answer counted once (U3-28) | ✅ | ✅ | ✅ | ✅ | ❓ | #34 `60a49a9`. |
| History secret scan (SE08) | ✅ | ✅ paper | ✅ no PR | n/a | ❓ | Done on paper, no code. Deploy keys and secrets were unreadable (403); owner reads them in repo settings. |
| Design tokens and design docs (S01, S05) ★ | ✅ ★ | ✅ | ✅ | ✅ | ❓ | #68 `27b0327`, #69 `49d0e4c`. |
| Tests, CI, docs truth pass (T01 to T03) | ✅ | ✅ | ✅ | ✅ | ❓ | #1 `56dd9ba`, #7 `19c0628`, #12 `ceecfa2`, #13 `c6194cb`, #52 `e2d84ab`, #72 `216bd95` (DOM test runner). No site change. |
| Practice mode, challenges, learning paths, simulation (FE01 to FE06) | ✅ | ❌ | ❌ | ❌ | ❌ | Not built. Matrix part 2 tasks NOOR-FEAT-01 to 06. |
| Lesson quality checks (FE06) | ✅ | ❌ | ❌ | ❌ | ❌ | Not built. |
| AI: search-gap report, safety fixtures, PII guard (I03, I07, I08) | ✅ | ❌ | ❌ | ❌ | ❌ | Not built. Model calls wait on an owner key. |
| Source registry and content metadata (U3-50, U3-51) | ✅ | ❌ | ❌ | ❌ | ❌ | Not built. Needed before any Quran or hadith import. |
| Security follow-ups, CI scans, limits inventory (SE09, SE11, U3-32, U3-36) | ✅ | ❌ | ❌ | ❌ | ❌ | No PR found on main for these rows. |
| axe in CI, browser journeys, PR template, test account (T05 to T08, U3-46) | ✅ | ❌ | ❌ | ❌ | ❌ | One Playwright spec exists (#61), not run in CI. No browser tool on the build host; no CI workflow scope. |
| Permissions catalogue, timed grants, alert inbox, scheduled publish (U3-01 to U3-06) | ✅ | ❌ | ❌ | ❌ | ❌ | Not built. |
| PWA, learner home, mastery table, scenario schema (U3-12, 13, 29, 31) | ✅ | ❌ | ❌ | ❌ | ❌ | Not built. |
| Editorial release workflow (A17) | ✅ | ❌ | ❌ | ❌ | ❌ | Owner decision: name the scholarly board (Q12, Q14). |
| Quran display font, reading page, licensed text (F08, F17, FE13) | ✅ | ❌ | ❌ | ❌ | ❌ | Owner decision: Q22 scholar choice, Q15 licence. |
| Payments, wallet, redemption, pricing admin (A18, O19-10b, O19-10c, O19-11k) | ✅ | ❌ | ❌ | ❌ | ❌ | Owner decision. `PAYMENTS_ENABLED` stays off. |
| Notifications and mail (A19, S08) | ✅ | ❌ | ❌ | ❌ | ❌ | Owner decision: mail provider (Q7). |
| CSP nonces instead of unsafe-inline (O19-13d) | ✅ | ❌ | ❌ | ❌ | ❌ | Blocked outside noor: vinext cannot pass a per-request nonce. CSP stays Report-Only. |
| Production smoke results per deploy (O19-14b) | ✅ | n/a | n/a | n/a | ❓ | Only partly collected. See the checks above. |
| Backups with restore test, monitoring, branch protection, legal notice (SE12 to SE14) | ✅ | ❌ | ❌ | ❌ | ❓ | Owner decisions. Whether the owner did any of it is not in the files. |

## Counts

Rows in the table: 60. Many rows group several small PRs.

| Mark | Rows |
|---|---|
| ✅ built, merged, deployed and verified live | 7 |
| ✅ built and merged, verified live ❓ (no matching check; includes SE08, a paper task with no deploy) | 37 |
| ❌ not built, not merged or not deployed | 14 |
| ❓ unclear | 2 (production smoke results, ops items SE12 to SE14) |

## Branches

Remote branches not merged into `origin/main`, from `git branch -r --no-merged origin/main`: one.

| Branch | Last commit | State |
|---|---|---|
| `origin/noor/fe-recite-along-c1` | `173c1dd`, 2026-11-30 22:52 +0000, "test(quran): step A card test allows the flag-gated C1 headers and the exact @tilawa/core pin" | Unfinished. 3 commits ahead of main (`git rev-list --count origin/main..origin/noor/fe-recite-along-c1`). No PR. It was cut before main moved on (the plan note says 8c43caf), so main must be merged in before a PR. Needs `@tilawa/core` 2.0.0 and its exact pin. |

`origin/closeout/2026-12-05` (pass 1, `7df2345`) also shows as unmerged in this clone because it was not fetched after chat-3 merged it as `2b4ec28`. It is docs only and is not work to ship.

Local only, not on the remote and not counted: `local/merge-test-pr24` (a test branch from the audit of 2026-12-04, not work to ship).

## Pass 2 (2026-12-05): 60 rows checked, 3 fixed

Checked: all 87 PR numbers against `git log --merges --first-parent 152f55b` (86 merged, #24 closed and replaced by #41, none missing). Every merge sha cited in the rows exists and is on the first-parent line of `152f55b`, so every Merged and Deployed mark holds. Unmerged branches re-listed: only `noor/fe-recite-along-c1` (`173c1dd`, 3 ahead). Health route file exists. Three commands in VERIFY_COMMANDS match the sheets (`REVISION` read, `migrations list`, `noor-deploy` and rollback). Matrix rows ADM-05 to 08, SHR-01 to 05, FE-07, FE-09 match the marks here.

Fixes:
1. Fonts row (F07): Verified live changed from ✅ to ❓. The CSP is Report-Only, so it cannot prove no remote font call. Counts are now 7 and 37.
2. Header and REMAINING: main is `2b4ec28` (docs only) on top of live `152f55b`, not equal to live. VERIFY_COMMANDS steps 1, 2 and 5 reworded to match.
3. Branches: noted the pass 1 branch `closeout/2026-12-05`, which looks unmerged in a clone that did not fetch. REMAINING got a browser fonts check in the P1 eye-check row.

Not checked: `2b4ec28` itself (not in this clone, no fetch allowed), live site, tests.
