#!/usr/bin/env bash
# upstream-weekly-sync — sync branch + PR automation (Todo 5).
# Scope: .github/upstream-sync/ only. Never touches dist/ .codegraph/ graphify-out/ .omo/evidence/.
#
# What it does:
#   1. git fetch origin dev --tags            (skipped when DRY_RUN=1 or SKIP_FETCH=1)
#   2. Diff origin/dev against the marker (.github/upstream-sync/last-evaluated.json
#      field last_evaluated_sha, overridable via MARKER_SHA env for dry-runs).
#   3. If zero integrable commits -> NO-OP exit 0, creates/pushes nothing.
#   4. Else creates branch automation/upstream-sync-YYYYMMDD from the canonical
#      train (default scratch/merge-12), pushes it, and opens a PR with
#      `gh pr create --base <train> --label automation/upstream-sync`.
#
# Usage:
#   DRY_RUN=1 ./create-sync-pr.sh            # no fetch/push/branch/PR; prints branch + body
#   ./create-sync-pr.sh                       # real run (fetch + branch + push + gh pr create)
#
# Env overrides (all optional):
#   MARKER_FILE      default .github/upstream-sync/last-evaluated.json
#   MARKER_SHA       override marker SHA (dry-run fixture without touching the file)
#   BASE_BRANCH      default scratch/merge-12 (canonical train)
#   LABEL            default automation/upstream-sync
#   SYNC_DATE        default $(date +%Y%m%d); sets the YYYYMMDD in the branch name
#   DRY_RUN=1        print computed branch name + PR body, create nothing
#   SKIP_FETCH=1     skip the fetch step (offline / already fetched)
#   INTEGRABLE_SHAS  space-separated SHAs to treat as integrable. When SET (even
#                    empty) it wins over the auto range; when UNSET the script uses
#                    every new commit in marker..origin/dev as integrable candidate.
#                    Set to "" to force the empty-integrable no-op path.
#   PR_BODY_OUT      when set (dry-run), also write the rendered PR body to this file
#
# Exact gh command used by the real path (also echoed in dry-run):
#   gh pr create --base <BASE_BRANCH> --head <BRANCH> \
#     --title "chore(sync): upstream-sync <YYYYMMDD> <marker-sha7>" \
#     --label automation/upstream-sync --body-file <tmpfile>
set -euo pipefail

MARKER_FILE="${MARKER_FILE:-.github/upstream-sync/last-evaluated.json}"
BASE_BRANCH="${BASE_BRANCH:-scratch/merge-12}"
LABEL="${LABEL:-automation/upstream-sync}"
SYNC_DATE="${SYNC_DATE:-$(date +%Y%m%d)}"
BRANCH="automation/upstream-sync-${SYNC_DATE}"
DRY_RUN="${DRY_RUN:-0}"
SKIP_FETCH="${SKIP_FETCH:-0}"

# 1) Fetch (first command of the real path; abort on failure).
if [ "$DRY_RUN" != "1" ] && [ "$SKIP_FETCH" != "1" ]; then
  git fetch origin dev --tags || { echo "fetch origin dev --tags failed — ABORT" >&2; exit 1; }
fi

# 2) Marker SHA: explicit override wins (lets dry-runs simulate a non-empty
#    range without touching the tracked marker file).
if [ -n "${MARKER_SHA:-}" ]; then
  MARKER_SHA_RESOLVED="$MARKER_SHA"
else
  if command -v python3 >/dev/null 2>&1; then
    MARKER_SHA_RESOLVED="$(python3 -c "import json;print(json.load(open(\"$MARKER_FILE\"))['last_evaluated_sha'])")"
  else
    MARKER_SHA_RESOLVED="$(grep -o '"last_evaluated_sha"[[:space:]]*:[[:space:]]*"[^"]*"' "$MARKER_FILE" | grep -o '[0-9a-f]\{7,\}')"
  fi
fi
ORIGIN_DEV_SHA="$(git rev-parse origin/dev)"
MARKER_SHA7="$(git rev-parse --short=7 "$MARKER_SHA_RESOLVED")"
ORIGIN_SHA7="$(git rev-parse --short=7 "$ORIGIN_DEV_SHA")"

# 3) Diff from marker.
ALL_NEW="$(git rev-list "${MARKER_SHA_RESOLVED}..${ORIGIN_DEV_SHA}" --reverse || true)"

# Integrable resolution: explicit env wins (even when empty), else all new commits.
if [ "${INTEGRABLE_SHAS+x}" = "x" ]; then
  # shellcheck disable=SC2086
  INTEGRABLE_LIST="$INTEGRABLE_SHAS"
else
  INTEGRABLE_LIST="$ALL_NEW"
fi
# Normalise whitespace-only to empty.
if [ -z "$(echo "$INTEGRABLE_LIST" | tr -d '[:space:]')" ]; then
  INTEGRABLE_LIST=""
fi

# 4) Zero integrable -> no-op, exit 0, create nothing.
if [ -z "$INTEGRABLE_LIST" ]; then
  echo "NO-OP: zero integrable commits (marker ${MARKER_SHA7}..origin/dev ${ORIGIN_SHA7} empty or INTEGRABLE_SHAS empty). No branch created, no PR opened, marker untouched."
  exit 0
fi
INTEGRABLE_COUNT="$(echo "$INTEGRABLE_LIST" | wc -w | tr -d ' ')"

# 5) Render PR body: integrable table + descartada placeholder + marker SHA.
INTEGRABLE_ROWS=""
for sha in $INTEGRABLE_LIST; do
  full="$(git rev-parse "$sha")"
  short="$(git rev-parse --short=7 "$sha")"
  subject="$(git log -1 --format=%s "$sha")"
  subject="${subject//|/\\|}"
  INTEGRABLE_ROWS="${INTEGRABLE_ROWS}| ${short} | ${subject} | TBD (run-prompt Sec 2) | TBD (IS-2 anchor) | TBD | cherry-pick ${short} onto ${BASE_BRANCH} |\n"
done

PR_BODY="$(cat <<EOF
# upstream-weekly-sync ${SYNC_DATE}

- marker: \`${MARKER_SHA_RESOLVED}\` (marker-sha7 \`${MARKER_SHA7}\`)
- origin/dev: \`${ORIGIN_DEV_SHA}\` (\`${ORIGIN_SHA7}\`)
- base/train: \`${BASE_BRANCH}\`
- head: \`${BRANCH}\`
- integrable count: ${INTEGRABLE_COUNT}
- run prompt: \`.github/upstream-sync/run-prompt.md\`

## Integrable (portable — cherry-pick candidates)

| SHA | subject | runtime surface | why portable (IS-2) | risk | cherry-pick note |
|-----|---------|-----------------|---------------------|------|------------------|
$(printf '%b' "$INTEGRABLE_ROWS")
## Descartada (discarded — with reason)

| SHA | subject | reason (one line, cites rule) |
|-----|---------|-------------------------------|
| (pending) | (filled by run-prompt §3 classification) | docs-only \\| web/marketing \\| #10439-toast \\| generated-map \\| prose-test-pin \\| not-runtime (IS-2) \\| deferred-generation |

## Marker

Advance \`last_evaluated_sha\` → \`${ORIGIN_DEV_SHA}\` inside this PR (per \`.github/upstream-sync/README.md\` collector protocol §7) so fresh worktrees pick it up from the train branch.
EOF
)"

# 6) Dry-run: prove branch-name computation + body rendering, change nothing.
if [ "$DRY_RUN" = "1" ]; then
  echo "DRY-RUN: no fetch/push/branch/PR performed."
  echo "BRANCH=${BRANCH}"
  echo "BASE=${BASE_BRANCH}"
  echo "LABEL=${LABEL}"
  echo "TITLE=chore(sync): upstream-sync ${SYNC_DATE} ${MARKER_SHA7}"
  echo "GH_CMD=gh pr create --base ${BASE_BRANCH} --head ${BRANCH} --title \"chore(sync): upstream-sync ${SYNC_DATE} ${MARKER_SHA7}\" --label ${LABEL} --body-file <tmpfile>"
  echo "----- PR BODY BEGIN -----"
  printf '%s\n' "$PR_BODY"
  echo "----- PR BODY END -----"
  if [ -n "${PR_BODY_OUT:-}" ]; then
    printf '%s\n' "$PR_BODY" > "$PR_BODY_OUT"
    echo "WROTE_BODY_TO=${PR_BODY_OUT}"
  fi
  exit 0
fi

# 7) Real path: branch from canonical train, push, open PR. Never against master/dev.
git checkout -B "$BRANCH" "$BASE_BRANCH"
git push -u origin "$BRANCH"
BODY_FILE="$(mktemp)"
printf '%s\n' "$PR_BODY" > "$BODY_FILE"
gh pr create --base "$BASE_BRANCH" --head "$BRANCH" \
  --title "chore(sync): upstream-sync ${SYNC_DATE} ${MARKER_SHA7}" \
  --label "$LABEL" --body-file "$BODY_FILE"
rm -f "$BODY_FILE"
