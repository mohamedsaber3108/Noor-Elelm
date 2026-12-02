# Open decisions (S05)

Decisions only the owner can make. Each row names the one thing that unblocks it. Rows marked "default taken" are built on a default the owner may change.

## Waiting on the owner

| row | what | the one thing needed |
|---|---|---|
| A17 | editorial release workflow, NEEDS_SOURCE to RELEASED by role | name the scholarly board (Q12, Q14) |
| A18 / O19-11k | pricing versions, coupons, finance screens, payments, organisations | payment provider and the money decision; `PAYMENTS_ENABLED` stays off |
| A19 / S08 | notification inbox, mail notices, shared notification service | mail provider (Q7, paid) |
| O19-10b | redemption | a partner or reward source; `rewards` stay DISABLED until then |
| O19-10c | wallet (balance, history, refunds) | confirm the wallet is the shared api service, not a noor copy |
| O19-11d rest | admin AI model calls | a model provider key; the kill switch stays off |
| F08 | Quran display font and diacritics | scholar choice (Q22) |
| F17 | Quran reading page | licensed Quran text (Q15); noor shows verse numbers only, no Quran text |
| F15 | design kits and 3D hero designs | licences, and approval for 3D asset spend |
| S09 | shared ui-kit, admin-shell and token repos | creating the repos |
| O19-14b | production smoke results per deploy | the owner runs the deploy batches in `DEPLOY_BATCH.md` |

## Waiting outside noor

| row | what | the one thing needed |
|---|---|---|
| O19-13d | CSP nonces instead of unsafe-inline | vinext must pass a per-request nonce |
| F18 C1 | on-device recite-along engine | `@tilawa/core` 2.0.0 passes the 7-day release-age rule on 2026-12-07 18:13 UTC |

## Defaults taken (owner may change)

| question | default |
|---|---|
| Q10 landing design | own design, no reference site |
| Q15 Quran text | numbers only, no Quran text |
| Q16 digits | Western digits for prices and codes |
| H1 recite-along engine | planned (F18 C1): load from tilawa.dev behind `RECITE_ALONG_ENABLED`, off in production; today the Tilawa card is a link only |
| points per first correct answer | setting `points.first_correct`, one of 0, 1, 2, 3, 5, default 1 |
| free-tier line | setting `site.free_tier_note_ar`, default "بلا دفع حاليًا", no digits allowed |
