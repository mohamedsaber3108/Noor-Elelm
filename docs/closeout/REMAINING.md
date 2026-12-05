# Noor remaining work, 2026-12-05

Live `152f55b`; main is `2b4ec28` (docs only on top of `152f55b`). Nothing here is built by this closeout. Sizes: S under 1h, M, L.

| Item | Kind | Priority | Size | What it needs |
|---|---|---|---|---|
| Owner eye check of the live site (Tilawa card on `/quran`, pricing text, privacy text, page fade, admin corrections status, Arabic font, dialog, phone menu, 12px captions) | not deployed (unverified) | P1 | S | Also check in the browser network tab that fonts come from the site, not from Google (no check exists). Owner looks and reports. Pending since 2026-12-02 for the first six. |
| Admin settings page shows `events.enabled` OFF | not deployed (unverified) | P1 | S | Owner signs in and looks. Do not turn it on. |
| Signed-in admin check of the new pages (status page, KPIs, events counts, export) | not deployed (unverified) | P2 | S | Owner or a tester with a staff account and MFA. |
| `noor/fe-recite-along-c1` (Tilawa recite-along panel, flag `RECITE_ALONG_ENABLED` off) | not merged | P2 | M | `@tilawa/core` 2.0.0 passes the 7-day rule on 2026-12-07 18:13 UTC. Then merge main in, add exact pins and the dynamic import, open a PR. |
| Accessibility slice 2b: axe in CI, RTL screenshots, screen-reader pass by a person | blocked | P2 | M | A browser tool on the build host, and a CI workflow scope. A person does the screen-reader pass. |
| CSP nonces instead of `unsafe-inline`; CSP from Report-Only to enforce | blocked | P3 | L | vinext must pass a per-request nonce. |
| Practice mode, challenges, learning paths, revisions keep progress, guided simulation, lesson quality checks (FE01 to FE06) | not built | P2 | L | Owner decides priority. Content waits for approved sources and a scholar reviewer. |
| Source registry and content metadata (U3-50, U3-51) | not built | P2 | M | Must exist before any Quran, hadith or tafsir import. |
| Security follow-ups: audit row on 429, step-up for MFA reset and end-sessions, atomic last-admin promote, login timing (SE09) | not built | P2 | M | Targeted PRs with tests. |
| CI hardening, dependency and secret scans, limits inventory (SE11, U3-32, U3-36) | not built | P3 | M | Needs a CI workflow scope. |
| Browser journeys, test account, PR template, format-only pass (T05 to T09, U3-46) | not built | P3 | M | A browser on a host for journeys. |
| Permissions catalogue, effective-permissions page, timed grants, alert inbox, scheduled publish (U3-01 to U3-06) | not built | P3 | L | Owner decides if wanted. |
| PWA shell, learner home, mastery table, scenario schema (U3-12, 13, 29, 31) | not built | P3 | L | Depends on practice mode. |
| Search-gap report, AI safety fixtures, PII guard (I03, I07, I08) | not built | P3 | M | Fixtures need no model. |
| Editorial release workflow (A17) | owner decision | P1 | L | Owner names the scholarly board (Q12, Q14). |
| Quran display font, reading page, licensed Quran text (F08, F17, FE13) | owner decision | P2 | L | Q22 scholar choice. Q15 licence. |
| Payments, wallet, redemption, pricing admin, organisations (A18, O19-10b, O19-10c, O19-11k) | owner decision | P3 | L | Payment provider and money decision. Wallet should be the shared api service. `PAYMENTS_ENABLED` stays off. |
| Notifications and mail (A19, S08) | owner decision | P3 | M | Mail provider (Q7). |
| AI model calls in admin (O19-11d rest, I01, I02) | owner decision | P3 | L | A model provider key and cost cap. `ADMIN_AI_ENABLED` stays off. |
| Design kits, 3D heroes (F15) and shared ui-kit and token repos (S09) | owner decision | P3 | M | Licences, 3D spend approval, repo creation. |
| Ops: off-host backup with restore test, monitoring, branch protection on main, Egypt law 151/2020 notice (SE12 to SE14) | owner decision | P2 | L | Host, alert channel, GitHub permission, a lawyer. Not shown as done in any file. |
| Turn on `events.enabled` (recording of usage events) | owner decision | P3 | S | Owner decides. Privacy text already names 30, 60 or 90 day retention. |
| Production smoke results per deploy (O19-14b) | owner decision | P3 | S | Owner pastes results after each deploy. |
| Stale plan files: `.usam-ops/plan/PRS.md` rows stop at #66 in places; status-folder `PRS.md` is dated 2026-11-27; `CHANGELOG_SINCE_START.md` says main is `9313f30` | not built (docs) | P3 | S | Refresh from the first-parent list in CHECKLIST.md. |

## Not merged

| Branch | Reason |
|---|---|
| `origin/noor/fe-recite-along-c1` (`173c1dd`) | Unfinished. Waits for `@tilawa/core` 2.0.0 (2026-12-07 18:13 UTC). No PR. Not deleted. |

Items: 24 rows in the table above (the Not merged table repeats one of them). Unmerged branches: 1.

## Frozen work in flight (owner freeze)

Open pull requests on GitHub (read with the API): none. Unmerged remote branches: 1.

- `noor/fe-recite-along-c1` (`173c1dd`): Tilawa recite-along panel behind `RECITE_ALONG_ENABLED` (off). Built, no PR. Left: wait for `@tilawa/core` 2.0.0 to pass the 7-day package-age rule on 2026-12-07, then merge main in, pin exact versions, add the dynamic import, open a PR and run the 3 judges and a tester.
