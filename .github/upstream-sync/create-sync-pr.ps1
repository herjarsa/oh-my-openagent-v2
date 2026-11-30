# upstream-weekly-sync -- sync branch + PR automation, PowerShell mirror (Todo 5).
# Trivial port of create-sync-pr.sh for Windows shells. Same contract:
# fetch -> diff from marker -> zero integrable = no-op exit 0 -> else branch
# automation/upstream-sync-YYYYMMDD from scratch/merge-12, push, gh pr create.
# ASCII-only (PS 5.1 safe): no em-dashes, no section signs, no arrows.
#
# Usage:
#   $env:DRY_RUN = "1"; .\.github\upstream-sync\create-sync-pr.ps1   # dry-run, changes nothing
#   .\.github\upstream-sync\create-sync-pr.ps1                       # real run
#
# Env overrides: MARKER_FILE, MARKER_SHA, BASE_BRANCH, LABEL, SYNC_DATE,
# DRY_RUN, SKIP_FETCH, INTEGRABLE_SHAS (when defined, even empty, it wins),
# PR_BODY_OUT (dry-run body capture path).
#
# Exact gh command used by the real path (also printed in dry-run):
#   gh pr create --base <BASE_BRANCH> --head <BRANCH> --title "chore(sync): upstream-sync <YYYYMMDD> <marker-sha7>" --label automation/upstream-sync --body-file <tmpfile>
$ErrorActionPreference = "Stop"

$markerFile = if ($env:MARKER_FILE) { $env:MARKER_FILE } else { ".github/upstream-sync/last-evaluated.json" }
$baseBranch = if ($env:BASE_BRANCH) { $env:BASE_BRANCH } else { "scratch/merge-12" }
$label = if ($env:LABEL) { $env:LABEL } else { "automation/upstream-sync" }
$syncDate = if ($env:SYNC_DATE) { $env:SYNC_DATE } else { (Get-Date -Format "yyyyMMdd") }
$branch = "automation/upstream-sync-$syncDate"
$dryRun = $env:DRY_RUN -eq "1"
$skipFetch = $env:SKIP_FETCH -eq "1"

# 1) Fetch (skipped in dry-run / SKIP_FETCH). Abort on failure.
if (-not $dryRun -and -not $skipFetch) {
  git fetch origin dev --tags
  if ($LASTEXITCODE -ne 0) { throw "fetch origin dev --tags failed -- ABORT" }
}

# 2) Marker SHA: explicit override wins (dry-run fixture without touching the file).
if ($env:MARKER_SHA) {
  $markerSha = $env:MARKER_SHA
} else {
  $markerSha = (Get-Content $markerFile -Raw | ConvertFrom-Json).last_evaluated_sha
}
$originDevSha = (git rev-parse origin/dev).Trim()
$markerSha7 = (git rev-parse --short=7 "$markerSha").Trim()
$originSha7 = (git rev-parse --short=7 "$originDevSha").Trim()

# 3) Diff from marker.
$allNew = @(git rev-list "$markerSha..$originDevSha" --reverse | Where-Object { $_ -ne "" })

# Integrable resolution: explicit env wins (even empty), else all new commits.
if (Test-Path env:INTEGRABLE_SHAS) {
  $integrableList = @($env:INTEGRABLE_SHAS -split '\s+' | Where-Object { $_ -ne "" })
} else {
  $integrableList = $allNew
}

# 4) Zero integrable -> no-op, exit 0, create nothing.
if ($integrableList.Count -eq 0) {
  Write-Output "NO-OP: zero integrable commits (marker $markerSha7..origin/dev $originSha7 empty or INTEGRABLE_SHAS empty). No branch created, no PR opened, marker untouched."
  exit 0
}

# 5) Render PR body.
$rowLines = @()
foreach ($sha in $integrableList) {
  $short = (git rev-parse --short=7 "$sha").Trim()
  $subject = (git log -1 --format=%s "$sha").Trim()
  $subject = $subject -replace '\|', '\\|'
  $rowLines += "| $short | $subject | TBD (run-prompt Sec 2) | TBD (IS-2 anchor) | TBD | cherry-pick $short onto $baseBranch |"
}
$rowsText = $rowLines -join "`n"
$bodyLines = @(
  "# upstream-weekly-sync $syncDate",
  "",
  "- marker: ``$markerSha`` (marker-sha7 ``$markerSha7``)",
  "- origin/dev: ``$originDevSha`` (``$originSha7``)",
  "- base/train: ``$baseBranch``",
  "- head: ``$branch``",
  "- integrable count: $($integrableList.Count)",
  "- run prompt: ``.github/upstream-sync/run-prompt.md``",
  "",
  "## Integrable (portable -- cherry-pick candidates)",
  "",
  "| SHA | subject | runtime surface | why portable (IS-2) | risk | cherry-pick note |",
  "|-----|---------|-----------------|---------------------|------|------------------|",
  $rowsText,
  "",
  "## Descartada (discarded -- with reason)",
  "",
  "| SHA | subject | reason (one line, cites rule) |",
  "|-----|---------|-------------------------------|",
  "| (pending) | (filled by run-prompt Sec 3 classification) | docs-only / web-marketing / 10439-toast / generated-map / prose-test-pin / not-runtime (IS-2) / deferred-generation |",
  "",
  "## Marker",
  "",
  "Advance ``last_evaluated_sha`` to ``$originDevSha`` inside this PR (per ``.github/upstream-sync/README.md`` collector protocol Sec 7) so fresh worktrees pick it up from the train branch."
)
$body = $bodyLines -join "`n"

# 6) Dry-run: prove branch-name computation + body rendering, change nothing.
if ($dryRun) {
  Write-Output "DRY-RUN: no fetch/push/branch/PR performed."
  Write-Output "BRANCH=$branch"
  Write-Output "BASE=$baseBranch"
  Write-Output "LABEL=$label"
  Write-Output "TITLE=chore(sync): upstream-sync $syncDate $markerSha7"
  Write-Output "GH_CMD=gh pr create --base $baseBranch --head $branch --title `"chore(sync): upstream-sync $syncDate $markerSha7`" --label $label --body-file <tmpfile>"
  Write-Output "----- PR BODY BEGIN -----"
  Write-Output $body
  Write-Output "----- PR BODY END -----"
  if ($env:PR_BODY_OUT) {
    Set-Content -Path $env:PR_BODY_OUT -Value $body -Encoding UTF8
    Write-Output "WROTE_BODY_TO=$($env:PR_BODY_OUT)"
  }
  exit 0
}

# 7) Real path: branch from canonical train, push, open PR. Never against master/dev.
git checkout -B "$branch" "$baseBranch"
if ($LASTEXITCODE -ne 0) { throw "checkout -B $branch $baseBranch failed" }
git push -u origin "$branch"
if ($LASTEXITCODE -ne 0) { throw "push $branch failed" }
$tmp = [System.IO.Path]::GetTempFileName()
Set-Content -Path $tmp -Value $body -Encoding UTF8
gh pr create --base $baseBranch --head $branch --title "chore(sync): upstream-sync $syncDate $markerSha7" --label $label --body-file $tmp
Remove-Item $tmp -ErrorAction SilentlyContinue
