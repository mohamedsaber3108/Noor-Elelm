# Noor verify commands, 2026-12-05

Expected values: live and main are both `152f55b469859a741f315798743381e9f0599658`. No secrets are printed. Env var names only.

## 1. On a laptop

```bash
git fetch --all --prune
git branch -r --no-merged origin/main
git rev-parse origin/main
```

Expect: one branch, `origin/noor/fe-recite-along-c1`. Main is `2b4ec28...` (docs only) on top of `152f55b469859a741f315798743381e9f0599658`. Check with `git merge-base --is-ancestor 152f55b origin/main` (exit 0) and `git diff --stat 152f55b origin/main` (only `docs/closeout`).

## 2. On the server (NoorElelm, EC2)

```bash
cat /opt/noor-al-ilm/current/REVISION && systemctl is-active noor-al-ilm
```

Expect: `152f55b469859a741f315798743381e9f0599658`, then `active`.

Compare with main (run on the laptop after step 1). Live must be an ancestor of main, and the only difference must be docs:

```bash
git diff --stat 152f55b469859a741f315798743381e9f0599658 origin/main
```

Migration level on the server:

```bash
sudo -u noor -H env HOME=/var/lib/noor-al-ilm/home CI=1 bash -c "cd /opt/noor-al-ilm/current && /usr/local/bin/node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 migrations list DB --local --config dist/server/wrangler.json --persist-to /var/lib/noor-al-ilm/state"
```

Expect: `No migrations to apply.` (0015_events is applied.)

Local health (port 80 answers 404 on purpose, do not use it):

```bash
curl -s -o /dev/null -w "RESULT %{http_code}\n" http://127.0.0.1:8787/api/health
```

Expect: `RESULT 200`.

## 3. Public checks

```bash
curl -s https://nouralelm.usamif.com/api/health
for p in / /quran /pricing /privacy /library; do curl -s -o /dev/null -w "$p %{http_code}\n" https://nouralelm.usamif.com$p; done
curl -s -o /dev/null -w "admin-kpis %{http_code}\n" https://nouralelm.usamif.com/api/admin/kpis
curl -s -o /dev/null -w "admin-events %{http_code}\n" https://nouralelm.usamif.com/api/admin/events
curl -s -I https://nouralelm.usamif.com/ | grep -i -E "content-security|permissions-policy"
```

Expect:
- Health: `{"status":"ok","db":"ok"}`.
- `/`, `/quran`, `/pricing`, `/privacy`, `/library`: 200 each.
- `admin-kpis` and `admin-events`: 401 or 403 (chat-3 saw 403).
- CSP line with no `fonts.googleapis.com`. Permissions-Policy has `microphone=()`.
- In a browser, `/privacy` shows the section "أحداث الاستخدام".

## 4. Build and test (from a clone at main)

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm exec tsc --noEmit
pnpm test
pnpm build
```

These are the CI steps in `.github/workflows/ci.yml` (Node 22). Run one at a time; memory is tight on the build host. Optional after build: `pnpm check:exposure`.

## 5. Redeploy

Live has all the code on main (main adds only docs), so no deploy is needed. The newest sheet is `/home/ec2-user/projects/usam-ops-status/outputs/noor/DEPLOY_NOW_152f55b_part1.md`, `_part2.md`, `_part3.md`. It covers 7c10ec7 to 152f55b, which is already done. If main moves, a new sheet must be written for the new sha; no sheet covers anything after 152f55b.

To redeploy 152f55b anyway (same order as the sheet):

```bash
cat /opt/noor-al-ilm/current/REVISION | tee ~/noor-rollback.txt && sudo noor-backup pre-152f55b && sudo ls -lt /var/backups/noor-al-ilm 2>/dev/null | head -3
```

Expect: the live sha, no error, a new backup with size above 0. Take an EBS snapshot of the NoorElelm volume in the AWS console first.

```bash
git --git-dir=/srv/git/noor-al-ilm.git fetch https://github.com/mohamedsaber3108/Noor-Elelm.git main:refs/heads/main && git --git-dir=/srv/git/noor-al-ilm.git cat-file -e 152f55b469859a741f315798743381e9f0599658 && echo FOUND
```

Expect: `FOUND`.

```bash
sudo noor-deploy 152f55b469859a741f315798743381e9f0599658 && cat /opt/noor-al-ilm/current/REVISION && sleep 20 && curl -s -o /dev/null -w "RESULT %{http_code}\n" http://127.0.0.1:8787/api/health && systemctl is-active noor-al-ilm
```

Expect: build steps, REVISION `152f55b469859a741f315798743381e9f0599658`, `RESULT 200`, `active`. If the health check fails, noor-deploy puts the old release back by itself.

Undo:

```bash
sudo noor-deploy --rollback && cat /opt/noor-al-ilm/current/REVISION && sleep 20 && curl -s -o /dev/null -w "RESULT %{http_code}\n" http://127.0.0.1:8787/api/health
```

REVISION must match `~/noor-rollback.txt`. Migration 0015 is additive: the `events` table stays and old code ignores it. Restore the database from `/var/backups/noor-al-ilm/` only if data is damaged; it loses data written after the backup.

Flags: leave `events.enabled`, `admin.ai_enabled` (`ADMIN_AI_ENABLED` unset) and `PAYMENTS_ENABLED` off.
