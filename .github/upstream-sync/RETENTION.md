# upstream-weekly-sync — retention, rollback, budget caps

> Companion to `FORK-STRATEGY.md` ("Sync semanal full-auto") and
> `.github/upstream-sync/run-prompt.md` §§5.6–5.7. Version: 1.0.0 (2026-11-15).

## 1) Retention (worktrees + evidence)

- Keep the last **3 success** run worktrees
  (`.omo/evidence/<date>-upstream-weekly-sync/` with `marker.json`
  `status: success | success-empty`).
- **NEVER prune failures or aborts** (`aborted-fetch`, `aborted-regression`,
  gate-blocked runs). They are the audit trail.
- Pruning successes beyond 3 is allowed and is the ONLY permitted prune.
- Verify-before-prune (document, do not delete failures): before removing
  any old success dir, confirm its `marker.json` says `success*` and that
  at least 3 newer success dirs remain. This Todo documents the rule;
  no worktree deletion is performed by the docs task itself.

## 2) Rollback (patch-forward only)

- Fork rollback = **patch-forward only**: fix on the canonical train
  (`scratch/merge-12`), then `npm version patch` → new tag `v2-x.y.z+1` →
  push tag → `publish-fork.yml` publishes the fixed version. History is
  never rewritten on the train (no rebase, no force-push).
- `npm-dist-tag-rollback.yml` is **NOT for this fork**: it is an upstream
  workflow (`if: github.repository == 'code-yeongyu/oh-my-openagent'`,
  retags `oh-my-opencode` / `oh-my-openagent` / platform packages, refuses
  to move `latest`). The fork publishes `@herjarsa/oh-my-openagent-v2`
  via `publish-fork.yml` on `v2-*` tag push. Never run the upstream
  dist-tag workflow against the fork package.
- If a bad `v2-*` version ever reaches npm `latest`: publish a higher
  patch immediately (monotonicity rule: `next = max(published, local) +
  patch`); do NOT attempt to unpublish or move `latest` backwards.

## 3) Budget caps (per run — abort, don't truncate silently)

- Max **30 commits** classified per run.
- Max **15 files** deep-read (`git show <sha> -- <file>`) per run.
- Wall-clock: if the run cannot finish classification within its window,
  **abort** with `cost.note: "cap-hit, range truncated at <sha7>"` and
  carry the remainder to the next run (see run-prompt §5.6; live proof:
  2026-11-15 run hit the cap at 30/5091 commits, `origin/dev 8a3d2403`).
- Caps override completeness: a capped run records `marker.json` with the
  truncation note, never silently drops the unclassified remainder.

## 4) VERIFY (before DoneClaim)

- [ ] This file exists: `.github/upstream-sync/RETENTION.md`.
- [ ] `FORK-STRATEGY.md` links here (retention/rollback/caps line).
- [ ] `git diff --stat` shows ONLY docs + sync files (no `dist/`,
  no `.codegraph/`, no hard-fork edits, no pushes to upstream).
