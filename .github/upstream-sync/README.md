# upstream-sync — idempotency marker

Tracked file: `last-evaluated.json`

Fields:

- `last_evaluated_sha` — last `origin/dev` HEAD the collector evaluated.
- `evaluated_at_utc` — UTC timestamp of the last evaluation.
- `origin_dev_sha` — `origin/dev` HEAD observed at evaluation time
  (normally equals `last_evaluated_sha`; differs only if the fetch failed
  or the run aborted before advancing the marker).
- `discarded_shas[]` — SHAs seen and classified as discarded, kept so a
  re-run never re-proposes them.
- `note` — human-readable seed/rotation note.

## Collector protocol (idempotency)

1. `git fetch origin dev --tags` (abort on failure).
2. Read `last_evaluated_sha` from this marker.
3. `new_commits = git rev-list last_evaluated_sha..origin/dev`.
   - Empty range = no-op: no PR, marker untouched.
4. Classify each new commit as integrable or discarded.
5. Append discarded SHAs to `discarded_shas`.
6. Advance `last_evaluated_sha` (and `origin_dev_sha`) to the new
   `origin/dev` HEAD, stamp `evaluated_at_utc`.
7. **Commit the updated marker inside the sync PR**
   (`automation/upstream-sync-YYYYMMDD`, base `scratch/merge-12`).
   Base is `scratch/merge-12` because the `chore/fork-npm-publish` train (0.4.2) is stale vs registry `0.5.5`.
   The marker is a tracked file, so merging the PR is what persists the
   state — fresh worktrees (schedule `runInWorktree`) pick it up from the
   train branch on the next run instead of re-analyzing the same SHAs.

Second consecutive run with the same `origin/dev` SHA yields an empty
range and therefore zero duplicates. Proof:
`.omo/evidence/20261115-upstream-weekly-sync/task-4-idempotency.json`.
