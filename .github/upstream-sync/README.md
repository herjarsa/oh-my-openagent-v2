# upstream-weekly-sync - runbook and idempotency marker

This directory holds the weekly upstream + ECC sync procedure for
`herjarsa/oh-my-openagent-v2` (the OpenCode 2 edition).

## Files

- `run-prompt.md` - the executable runbook, currently version `1.6.0`. The
  scheduled task points at this file; it does not hold a copy.
- `last-evaluated.json` - tracked idempotency marker (fields below).

Retention (last 3 successes, never prune failures) and the 30-commit/15-file
caps are enforced by the runbook (section 5).

## Schedule pin contract

The scheduled task holds a pinned pointer with three values:

- version: `1.6.0` (must equal the `> Version:` line in `run-prompt.md`)
- base branch: `main`
- runbook path: `.github/upstream-sync/run-prompt.md`

The runbook's 0C.1 guard compares the pin with the file. A mismatch aborts with
`aborted-version-mismatch`; it never falls back to a pasted copy. To change
behavior, bump the runbook version, the 0C.1 expected version and the pin in the
same change.

## Marker fields (`last-evaluated.json`)

- `last_evaluated_sha` - last `origin/dev` HEAD the collector evaluated.
- `evaluated_at_utc` - UTC timestamp of the last evaluation.
- `origin_dev_sha` - `origin/dev` HEAD observed at evaluation time. Normally
  equals `last_evaluated_sha`; it differs only if the fetch failed or the run
  aborted before advancing the marker.
- `discarded_shas[]` - SHAs seen and classified as discarded, kept so a re-run
  never re-proposes them.
- `note` - human-readable seed/rotation note.

## Base branch

All sync commits land on `main`. Never `dev`, never an unpublished local tag.

## Gates and evidence

Gate verdicts are produced by each run; there is no pre-seeded gate file.
Every run writes to `.omo/evidence/<YYYYMMDD>-upstream-weekly-sync/` (CI logs,
classification tables, `marker.json`) and to `.omo/gates/` (verdicts). Both are
local and are never committed; neither may appear in a commit or a PR diff.
