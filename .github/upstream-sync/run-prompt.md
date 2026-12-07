# upstream-weekly-sync - semantic full-repo run prompt, Version: 1.8.1

> Version: 1.8.1 (2026-12-07) | canonical train: `chore/fork-npm-publish` (the fork's principal branch, carrying the highest published `v2-*` release; never a pinned SHA)
> Blob-SHA: 0916d09e53b0c80417e9f219bd028efcf010508b
> | upstream: remote `upstream` = `code-yeongyu/oh-my-openagent` (added by 0 when missing), branch `dev` (fetch `upstream dev --tags`)
> | fork remote: `fork` = `herjarsa/oh-my-openagent-v2` (added by 0 when missing); every push targets it
> | fork: `herjarsa/oh-my-openagent-v2`, remote `fork`
> | package: `@herjarsa/oh-my-openagent-v2` | publish: `.github/workflows/publish-fork.yml` on a `v2-*` tag push, dist-tag `ecc-next`, GitHub OIDC, never implicit `latest`
> | promote: `.github/workflows/publish-fork.yml` job `verify-artifact-and-promote-latest` on a `v2-*` tag push: verifies the registry tarball, then moves `latest`; a `workflow_dispatch` with `promote_tag` is remediation only
> | ECC upstream: `affaan-m/ECC`, branch `main` | content roots: `packages/shared-skills/ecc-{skills,agents,commands,rules}` -> `dist/ecc-*`
> | strategy: `FORK-STRATEGY.md` (soft-fork, cherry-pick selective, never full merge) | repo rules: `AGENTS.md`
> | this file is the ONLY versioned artifact of the weekly run. Evidence goes to `.omo/evidence/<YYYYMMDD>-upstream-weekly-sync/` (local, never committed).
>
> Changelog (one line per version; rules carry forward unless the line says otherwise):
> v1.1.0 adds binding CI-REPAIR (0A): fix the red baseline to green BEFORE classification, then gates re-eval MUST be true BEFORE merge -> bump -> tag -> push -> publish.
> v1.2.0 adds the ECC leg (0B, 2B): track `affaan-m/ECC` the same selective way - content roots only, routed profile first, everything else must prove it sums to the fork. ECC leg failures abort ONLY the ECC leg, never the upstream leg.
> v1.3.0 closes the loop: when gates are true AND integrable content was applied, the run EXECUTES the 5B publish chain (GitHub tag push + npm publish under `ecc-next`) instead of stopping at classification. `latest` is NEVER moved by this run. All versions are computed at runtime.
> v1.4.0 adds 5C AUTO-PROMOTE: after a green 5B publish, verify the PUBLISHED artifact and ask momus AND oracle independently; `latest` moves only on DOUBLE PASS with both verdicts on file. Any single BLOCK (or missing verdict) aborts the promote; the `ecc-next` release stands as-is.
> v1.5.0 turns the gate into a FIX LOOP: BLOCKs are fixed, re-verified and re-reviewed (max 3 fix rounds per gate, then abort + owner flag). Sequence: DOUBLE PASS -> publish NEW version (5B) -> verify artifact -> re-confirm both -> promote THAT version to `latest`. Never publish/promote on a single PASS, never retag an immutable version.
> v1.5.1 changes NOTHING normative: same rules as v1.5.0, version bumped because the scheduled task now holds a PINNED POINTER to this file (not a pasted copy). To change behavior, bump this version AND the pin. If invoked with a mismatched pin, ABORT with status `aborted-version-mismatch`.
> v1.6.0 re-anchors the run to the live OpenCode 2 line: the canonical train `main`, the upstream remote's `dev` branch as the only upstream, runtime scope limited to the OpenCode plugin tree (inherited Senpi fixtures are not runtime), CI baselines observed live instead of hardcoded, gates produced BY the run under `.omo/gates/`, new 0C ANCHOR GUARDS (runbook pin, version floor, promote job) fail-closed, and the schedule-pin contract documented in section 7.
> v1.7.0 re-anchors the run to the principal branch: the canonical train is `chore/fork-npm-publish`, the run fetches `origin/dev` alongside `upstream dev` and records it, the tracked marker carries `ecc_main_sha`/`ecc_version` so the ECC leg is idempotent, and a self-hash blob pin (`Blob-SHA`, asserted by 0C.1) joins the version pin. Retires `gates-spec.md`, `RETENTION.md`, `create-sync-pr.ps1`/`create-sync-pr.sh` (owner decision D4).
> v1.8.0 (owner decision 2026-12-07): `latest` ALWAYS follows the newest published version. A `v2-*` tag push publishes under `ecc-next` and the same workflow then runs `verify-artifact-and-promote-latest` (tarball installs, bin reports the version) before moving `latest` to it. Section 5C ASSERTS that automatic promote instead of dispatching it, and the D2 hold is retired: a manual `promote` dispatch is remediation for a failed automatic job only. The publish gate (momus + oracle) still decides WHETHER a tag is pushed.
> v1.8.1 changes only 5C timing: the automatic promote can need up to 25 minutes because npm answers "published" before the version is readable, so P4 polls for that long instead of five minutes. No rule is added or removed.

Executable runbook starts below the line. When invoked via the schedule pointer, read THIS FILE from the worktree - do not rely on a pasted copy. Follow sections in order.
Abort rules override everything: on abort, stop, record `marker.json` in the evidence dir with a `status` from the section 4 vocabulary, keep evidence, do NOT tag/publish/merge. Every abort path below writes that marker before stopping.

---

## 0) FETCH (first command, abort if it fails)

```powershell
# Resolve both remotes by URL, never by name: a fresh clone names its own repo
# `origin`, and fetching that would diff the fork against itself.
$upstreamUrl = 'https://github.com/code-yeongyu/oh-my-openagent.git'
$forkUrl = 'https://github.com/herjarsa/oh-my-openagent-v2.git'

git remote get-url upstream 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { git remote add upstream $upstreamUrl }
if ((git remote get-url upstream).Trim() -notmatch 'code-yeongyu/oh-my-openagent') {
  throw "remote upstream does not point at code-yeongyu/oh-my-openagent - ABORT run (aborted-fetch)"
}

git remote get-url fork 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { git remote add fork $forkUrl }
if ((git remote get-url fork).Trim() -notmatch 'herjarsa/oh-my-openagent-v2') {
  throw "remote fork does not point at herjarsa/oh-my-openagent-v2 - ABORT run (aborted-fetch)"
}

git fetch upstream dev --tags
if ($LASTEXITCODE -ne 0) { throw "fetch upstream dev --tags failed - ABORT run (aborted-fetch)" }

$shaNow = (git rev-parse upstream/dev).Trim()
git rev-parse "${shaNow}^{commit}" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "upstream/dev does not resolve to a commit - ABORT run (aborted-fetch)" }

git fetch origin dev --tags
if ($LASTEXITCODE -ne 0) { throw "fetch origin dev --tags failed - ABORT run (aborted-fetch)" }

$originDevSha = (git rev-parse origin/dev).Trim()
git rev-parse "${originDevSha}^{commit}" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "origin/dev does not resolve to a commit - ABORT run (aborted-fetch)" }

$runDate = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd")
$evidenceDir = ".omo/evidence/${runDate}-upstream-weekly-sync"
New-Item -ItemType Directory -Force -Path $evidenceDir | Out-Null
New-Item -ItemType Directory -Force -Path ".omo/gates" | Out-Null

function Write-Json([string]$path, $obj) {
  $full = [System.IO.Path]::GetFullPath((Join-Path (Get-Location).Path $path))
  [System.IO.File]::WriteAllText($full, ($obj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
}

$markerPath = ".github/upstream-sync/last-evaluated.json"
if (-not (Test-Path $markerPath)) {
  Write-Json "$evidenceDir/marker.json" @{ runDate = $runDate; status = "aborted-marker-missing"; originDevSha = $shaNow }
  throw "tracked marker $markerPath missing - ABORT run (aborted-marker-missing)"
}
try { $prevMarker = Get-Content $markerPath -Raw | ConvertFrom-Json } catch {
  Write-Json "$evidenceDir/marker.json" @{ runDate = $runDate; status = "aborted-marker-missing"; originDevSha = $shaNow }
  throw "tracked marker $markerPath unparsable - ABORT run (aborted-marker-missing)"
}
$prevSha = "$($prevMarker.last_evaluated_sha)".Trim()
git cat-file -e "${prevSha}^{commit}" 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Json "$evidenceDir/marker.json" @{ runDate = $runDate; status = "aborted-marker-missing"; originDevSha = $shaNow; prevSha = $prevSha }
  throw "last_evaluated_sha=$prevSha is not a commit - ABORT run (aborted-marker-missing)"
}

"prev=$prevSha now=$shaNow"
git merge-base --is-ancestor $prevSha $shaNow
if ($LASTEXITCODE -ne 0) {
  Write-Json "$evidenceDir/marker.json" @{ runDate = $runDate; status = "aborted-regression"; originDevSha = $shaNow; prevSha = $prevSha }
  throw "upstream/dev regressed vs $prevSha - ABORT run (aborted-regression)"
}
```

1. If the fetch fails for any reason (network, auth, non-zero exit): **ABORT the run**.
   Record marker `status: aborted-fetch`. The tracked marker is left untouched.
2. The previous SHA comes from the tracked idempotency marker
   `.github/upstream-sync/last-evaluated.json` on `chore/fork-npm-publish`, never from a dated evidence
   directory: a fresh worktree has no evidence history, but it always has the tracked file.
   Missing or unparsable marker: **ABORT** with `status: aborted-marker-missing` and land the
   seeded file first (see `README.md`). Never invent a previous SHA.
3. If `$shaNow -eq $prevSha`: still run the diff (empty expected) and record
   `status: success-empty` with the same SHA. No new commits means no new work, not a failure.
4. If the SHA **regressed** (`git merge-base --is-ancestor` exits non-zero): **ABORT**,
   record `status: aborted-regression`. A non-zero exit above 1 is also an abort: fail-closed.
5. Record `$shaNow` in the new marker (`originDevSha`). Every later section references this
   SHA, never a moving ref.
6. Fetch `origin/dev` (the fork's legacy `dev` ref) the same way and record `$originDevSha`
   in the new marker as `forkDevSha`. It is observed for the legacy-ref audit, never merged
   and never a merge base. A fetch or resolve failure ABORTS with `aborted-fetch`, exactly
   like an upstream fetch failure.

## 0A) CI-REPAIR (binding - fix the red baseline FIRST)

There is no inherited baseline. A fresh worktree has no prior CI log, so this section
OBSERVES the tree in front of it and records the exact EXIT codes and the first failure
lines. Do not copy a failure list from an older run.

Run in this order, mirroring `.github/workflows/publish-fork.yml`:

```powershell
bun install 2>&1 | Tee-Object -FilePath "$evidenceDir/ci-install.log"
$installExit = $LASTEXITCODE

bun run typecheck 2>&1 | Tee-Object -FilePath "$evidenceDir/ci-typecheck.log"
$typecheckExit = $LASTEXITCODE

bun test --timeout 30000 script postinstall.test.ts 2>&1 | Tee-Object -FilePath "$evidenceDir/ci-shard1.log"
$shard1Exit = $LASTEXITCODE

bun test --timeout 30000 `
  --path-ignore-patterns 'dist/**' `
  --path-ignore-patterns 'packages/web/**' `
  --path-ignore-patterns 'packages/lsp-tools-mcp/**' `
  --path-ignore-patterns 'packages/lsp-daemon/**' `
  --path-ignore-patterns 'packages/shared-skills/upstreams/**' `
  --path-ignore-patterns 'script/**' `
  --path-ignore-patterns 'postinstall.test.ts' `
  --path-ignore-patterns '.agents/**' `
  --path-ignore-patterns 'packages/omo-config-core/**' `
  . 2>&1 | Tee-Object -FilePath "$evidenceDir/ci-shard2.log"
$shard2Exit = $LASTEXITCODE

bun run build 2>&1 | Tee-Object -FilePath "$evidenceDir/ci-build.log"
$buildExit = $LASTEXITCODE

Write-Json "$evidenceDir/ci-exits.json" @{
  install = $installExit; typecheck = $typecheckExit; shard1 = $shard1Exit; shard2 = $shard2Exit; build = $buildExit
}

foreach ($log in @('ci-typecheck', 'ci-shard1', 'ci-shard2', 'ci-build')) {
  "== first failure lines: $log =="
  Get-Content "$evidenceDir/$log.log" | Select-String -Pattern 'error TS|error:|FAIL|Expected|Actual' |
    Select-Object -First 10 | ForEach-Object { $_.Line }
}
```

The shard list above matches `.github/workflows/publish-fork.yml` in this repository. Diff it
before trusting it:

```powershell
Select-String -Path '.github/workflows/publish-fork.yml' -Pattern 'bun test|path-ignore-patterns|bun run typecheck|bun run build|bun install'
```

**The workflow is the source of truth.** If the commands above disagree with it, run the
workflow's commands and update this file in the same run (it is the versioned artifact), then
continue.

Post-build release checks (also binding):

```powershell
if (-not (Test-Path 'dist/index.js'))   { throw "dist/index.js missing - ABORT (aborted-ci-unfixable)" }
if (-not (Test-Path 'dist/index.d.ts')) { throw "dist/index.d.ts missing - ABORT (aborted-ci-unfixable)" }
bun run build:schema
if ($LASTEXITCODE -ne 0) { throw "build:schema failed - ABORT (aborted-ci-unfixable)" }
bun run build:omo-schema
if ($LASTEXITCODE -ne 0) { throw "build:omo-schema failed - ABORT (aborted-ci-unfixable)" }
git diff --exit-code -- assets/oh-my-opencode.schema.json assets/omo.schema.json
if ($LASTEXITCODE -ne 0) { throw "committed schema artifacts are stale: run bun run build:schema and bun run build:omo-schema, commit the result - ABORT (aborted-ci-unfixable)" }
```

Repair rules (binding):

1. Diagnose every non-zero EXIT first. FIX it with minimal, runtime-safe changes on the
   train: the failing code, test, config or packaging line, nothing adjacent. If `bun install`
   rewrites `bun.lock` and no dependency change belongs to this run, restore the lock before
   committing: never commit lock churn as a side effect.
2. Re-run the failing command until `typecheck`, `shard1`, `shard2` and `build` are ALL EXIT 0.
   Record each fresh EXIT in `ci-exits.json`.
3. FORBIDDEN repairs: `test.skip`, deleting or weakening a failing test, `continue-on-error`,
   a retry loop that hides flakiness, `--admin`, or disabling a required check. Fix the code.
4. If unfixable in this tree (a missing API with no safe shim, a broken toolchain):
   **ABORT** with `status: aborted-ci-unfixable`, cite the first failure lines, and stop.
5. ONLY after CI is green proceed to 0C, then 0B, then classification, then the section 5 gates.

## 0C) ANCHOR GUARDS (fail-closed - after 0A, before 0B)

Three guards. Each writes its exact marker status and ABORTS on failure. None can be skipped,
softened, or overridden by a later green CI. A run with an anchor failure does not classify,
tag, publish or promote.

### 0C.1 Runbook pin

The scheduled task holds a pinned pointer (section 7). It supplies three values. Copy them from the
invocation's `SYNC-PIN` line VERBATIM; do not substitute this file's header. No pin line means
fail-closed, not "assume current". The file additionally carries a self-hash `Blob-SHA` header
line (the blob pin); 0C.1 recomputes it from the file bytes minus that line and aborts on any
disagreement, so an edited file that was not re-pinned cannot run.

```powershell
# Replace the three placeholders with the values from the invocation's SYNC-PIN line.
$pinVersion = "<pin-version>"
$pinBase    = "<pin-base>"
$pinPath    = "<pin-path>"

$expected = "1.8.1"
$runbookPath = ".github/upstream-sync/run-prompt.md"
$m = Select-String -Path $runbookPath -Pattern '^> Version: ([0-9]+\.[0-9]+\.[0-9]+)' | Select-Object -First 1
$headerVersion = if ($m) { $m.Matches[0].Groups[1].Value } else { "" }

$pinOk = ($pinVersion -eq $expected) -and ($headerVersion -eq $expected) -and
         ($pinBase -eq "chore/fork-npm-publish") -and ($pinPath -eq $runbookPath)
if (-not $pinOk) {
  $found = "pin=$pinVersion base=$pinBase path=$pinPath header=$headerVersion"
  Write-Json "$evidenceDir/marker.json" @{
    runDate = $runDate; originDevSha = $shaNow; status = "aborted-version-mismatch";
    expected = "1.8.1"; found = $found
  }
  throw "ABORT aborted-version-mismatch ($found)"
}

$blobHeader = Select-String -Path $runbookPath -Pattern '^> Blob-SHA: ([0-9a-f]{40})' | Select-Object -First 1
$blobExpected = if ($blobHeader) { $blobHeader.Matches[0].Groups[1].Value } else { "" }
$rawBytes = [System.IO.File]::ReadAllBytes($runbookPath)
$normalized = [System.Text.Encoding]::UTF8.GetString($rawBytes) -replace "`r`n", "`n"
$stripped = (($normalized -split "`n" | Where-Object { $_ -notmatch '^> Blob-SHA:' }) -join "`n") + "`n"
$blobTmp = [System.IO.Path]::GetTempFileName()
[System.IO.File]::WriteAllText($blobTmp, $stripped, (New-Object System.Text.UTF8Encoding($false)))
$blobActual = (git hash-object $blobTmp).Trim()
Remove-Item $blobTmp -Force
if ([string]::IsNullOrEmpty($blobExpected) -or ($blobActual -ne $blobExpected)) {
  $blobFound = "blob expected=$blobExpected actual=$blobActual"
  Write-Json "$evidenceDir/marker.json" @{
    runDate = $runDate; originDevSha = $shaNow; status = "aborted-version-mismatch";
    expected = "1.8.1"; found = $blobFound
  }
  throw "ABORT aborted-version-mismatch ($blobFound)"
}
```

The marker for this abort is exactly `{"status": "aborted-version-mismatch", "expected":
"1.8.1", "found": "<actual>"}` (the run record also carries `runDate` and `originDevSha`).
A pointer pin and a file header that disagree means the schedule is running a procedure the
file does not describe. Stopping is the only safe outcome. A recomputed blob that disagrees
with the `Blob-SHA` header aborts the same way: the file on disk is not the pinned procedure.

### 0C.2 Version anchor

The train's `package.json` version must be `>=` the registry floor, where the floor is the
higher of `dist-tags.latest` and `dist-tags.ecc-next`.

```powershell
$pkgVersion = "$((Get-Content package.json -Raw | ConvertFrom-Json).version)".Trim()

$latestRaw = npm view '@herjarsa/oh-my-openagent-v2' dist-tags.latest 2>$null
$latestExit = $LASTEXITCODE
$eccRaw = npm view '@herjarsa/oh-my-openagent-v2' dist-tags.ecc-next 2>$null
$eccExit = $LASTEXITCODE

$semver = '^[0-9]+\.[0-9]+\.[0-9]+$'
$latest  = "$latestRaw".Trim()
$eccNext = "$eccRaw".Trim()

if (($latestExit -ne 0) -or ($eccExit -ne 0) -or
    -not ($latest -match $semver) -or -not ($eccNext -match $semver) -or
    -not ($pkgVersion -match $semver)) {
  Write-Json "$evidenceDir/marker.json" @{
    runDate = $runDate; originDevSha = $shaNow; status = "aborted-anchor-mismatch";
    local = $pkgVersion; published = "unparsable"
  }
  throw "ABORT aborted-anchor-mismatch (registry answer unparsable; never proceed)"
}

$floor = @($latest, $eccNext) | Sort-Object { [version]$_ } -Descending | Select-Object -First 1
if ([version]$pkgVersion -lt [version]$floor) {
  Write-Json "$evidenceDir/marker.json" @{
    runDate = $runDate; originDevSha = $shaNow; status = "aborted-anchor-mismatch";
    local = $pkgVersion; published = $floor
  }
  throw "ABORT aborted-anchor-mismatch (local $pkgVersion < published $floor)"
}
```

This guard exists because a **higher-but-content-regressive publish** is the failure mode that
matters. Publishing `0.5.9` over `0.5.8` is monotonic and passes the section 5 monotonicity math even
if the `0.5.9` tree is missing content that shipped in `0.5.8`. Monotonicity alone only proves
the next number is larger; it does not prove the tree behind it is not behind the published
one. The floor forces the train to carry at least the published line before a higher version
can be computed from it.

Fail-closed on the registry answer: a network error, a non-zero `npm view` exit, an empty
string, or a non-semver answer ABORTS. Never fall back to a local version, a cached value, or
"probably unchanged". If the anchor aborts because the train lags the registry, bring the
train forward to the highest published `v2-*` tag content and rerun. Never lower the floor,
never edit `package.json` downward, never publish from a lagging train.

### 0C.3 Workflow anchor

`.github/workflows/publish-fork.yml` must contain a `promote:` job.

```powershell
$wfPath = ".github/workflows/publish-fork.yml"
$hasPromoteJob = (Test-Path $wfPath) -and [bool](Select-String -Path $wfPath -Pattern '^\s*promote:\s*$' -Quiet)
$hasAutoPromote = (Test-Path $wfPath) -and [bool](Select-String -Path $wfPath -Pattern '^\s*verify-artifact-and-promote-latest:\s*$' -Quiet)
if (-not $hasAutoPromote) {
  Write-Json "$evidenceDir/marker.json" @{
    runDate = $runDate; originDevSha = $shaNow; status = "aborted-workflow-mismatch";
    expected = "1.8.1"; found = "no automatic latest promote job in $wfPath"
  }
  throw "ABORT aborted-workflow-mismatch (no verify-artifact-and-promote-latest job in $wfPath)"
}
if (-not $hasPromoteJob) {
  Write-Json "$evidenceDir/marker.json" @{
    runDate = $runDate; originDevSha = $shaNow; status = "aborted-workflow-mismatch"
  }
  throw "ABORT aborted-workflow-mismatch (no promote job in $wfPath)"
}
```

The promote job is the ONLY path that moves `latest`. A workflow without it makes section 5C
unrunnable and would strand a freshly published `ecc-next` version with no promote path. The
run must not publish into that state. If the train predates the promote job, bring the train
forward to the highest published `v2-*` tag content and rerun. Never bypass by deleting this
guard or by hand-running `npm dist-tag add`.
> LATEST POLICY (2026-12-07, retires the D2 hold): `latest` ALWAYS follows the newest published version. A `v2-*` tag push publishes under `ecc-next`, and the same workflow then runs `verify-artifact-and-promote-latest`, which proves the registry tarball installs and its bin reports the version BEFORE moving `latest` to it. Section 5C therefore ASSERTS the automatic promote instead of dispatching it; a manual `promote` dispatch is remediation only, when the automatic job failed. The publish gate (momus + oracle) still decides WHETHER a tag is pushed. This narrows what 5C may do; it weakens no fail-closed guard.

## 0B) ECC-FETCH (second source - aborts ONLY the ECC leg)

ECC upstream: `https://github.com/affaan-m/ECC` (MIT; skills/agents/commands/rules vendor
source of `packages/shared-skills/ecc-*`). Track it with the same fetch -> diff -> classify ->
marker discipline, but as file-content ports, never merges. ECC is not our history, so
cherry-pick does not apply.

```powershell
$eccUrl = "https://github.com/affaan-m/ECC.git"
git remote get-url ecc 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { git remote add ecc $eccUrl }

git fetch ecc main --tags
if ($LASTEXITCODE -ne 0) { throw "fetch ecc main --tags failed - ABORT ECC leg only (upstream leg continues)" }

$eccShaNow = (git rev-parse ecc/main).Trim()
$eccVersion = (git show "${eccShaNow}:VERSION" 2>$null)
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($eccVersion)) {
  $eccVersion = "unknown"
} else {
  $eccVersion = "$eccVersion".Trim()
}
"ECC SHA=$eccShaNow VERSION=$eccVersion"

# Previous ECC SHA comes from the tracked marker's ecc_main_sha: idempotent across worktrees.
# Null means no ECC evaluation has been recorded yet: run the full four-root diff.
$prevEccSha = $null
try { $prevEccSha = (Get-Content $markerPath -Raw | ConvertFrom-Json).ecc_main_sha } catch { $prevEccSha = $null }
if ([string]::IsNullOrWhiteSpace("$prevEccSha")) { $prevEccSha = $null }
```

1. Compare `$eccShaNow` with `$prevEccSha` when one exists. Identical SHA: record the ECC leg
   as `status: success-empty` (still run the four-root diff, empty expected). Regressed SHA
   (not a descendant): **ABORT the ECC leg only**, record `eccStatus: aborted-regression`.
   and leave the tracked marker UNTOUCHED (the ECC leg is idempotent: a leg abort never
   advances `ecc_main_sha`). No recorded `ecc_main_sha` (null): record `eccPrevSha: null`
   and run the full four-root diff (the ECC cap bounds the cost). Never guess a previous ECC SHA.
2. Record `$eccShaNow`, `$eccVersion` and `$prevEccSha` in the new marker. Every ECC row
   references this SHA and version, never a moving ref.
3. SCOPE (hard boundary, the anti-noise rule): `skills/`, `agents/`, `commands/`, `rules/` at
   the ECC SHA, diffed against `packages/shared-skills/ecc-{skills,agents,commands,rules}`.
   Priority order: (a) the routed profile - served-body parity is the closure contract (every
   routed name must resolve to a real body in the packed artifact; a previous release shipped
   names without bodies, never again); (b) gap skills that fit the OpenCode harness;
   (c) security/research hardening that arrives with tests. Everything else must prove it sums.
4. Auto-**descartada** ECC (reason required, section 3 vocabulary):
   `ecc-other-harness` (adapters/installers for Claude/Codex/Cursor/Gemini/Zed/Kimi/etc.,
   `install.sh`/`install.ps1`, universal packaging), `ecc-legacy-shim` (`legacy-command-shims/`,
   we carry none), `ecc-docs/marketing` (`docs/`, website assets, sponsors, changelog-only),
   `ecc-non-opencode-runtime` (anything needing a non-OpenCode runtime), `ecc-docker`.
5. Cap (the ECC leg has its own, smaller budget): max 15 skills scanned, max 5 deep-reads
   (`git show <eccSha>:<path>`) per run; the remainder carries over with
   `cost.note: "ecc-cap-hit, remainder carried"`.

## 1) DIFF - semantic full-repo sweep (no hard path filter)

Range: `git log "$prevSha..$shaNow" --oneline` on `upstream/dev`, then per-commit
`git show --stat <sha>` plus targeted `git show <sha> -- <file>` for behavior files.

You MUST sweep the FULL repo, explicitly including (never excluding by path). The runtime
surfaces of THIS tree (the OpenCode 2 edition) are:

- Plugin adapter `packages/omo-opencode/src/`: the 5-tier hook composition (Session,
  ToolGuard, Transform, Continuation, Skill) wired through
  `packages/omo-opencode/src/plugin/hooks/create-*-hooks.ts` over `packages/omo-opencode/src/hooks/`;
  tools (`packages/omo-opencode/src/tools/`); agents
  (`packages/omo-opencode/src/agents/`); skill-MCP manager
  (`packages/omo-opencode/src/features/skill-mcp-manager/`); session/compaction
  (`packages/omo-opencode/src/plugin-interface.ts` plus the session tier); config chain
  (`packages/omo-opencode/src/config/` plus `packages/omo-opencode/src/plugin-handlers/`);
  doctor/probe (`packages/omo-opencode/src/cli/doctor/`).
- Harness-neutral cores: `packages/*-core/` plus `packages/boulder-state/`,
  `packages/rules-engine/`, `packages/utils/`.
- MCP packages: `packages/ast-grep-mcp/`, `packages/git-bash-mcp/`,
  `packages/lsp-daemon/`, `packages/lsp-tools-mcp/`.
- Shared skills: `packages/shared-skills/` (skills plus the `ecc-*` content roots), built by
  `script/build-shared-skills-assets.ts` into `dist/ecc-*`.

**Inherited Senpi fixtures are NOT runtime.** `crates/senpi-desktop-*`,
`packages/memory-core/src/search/senpi-session-provider.*` and `script/senpi-hooks-state*`
survive as inherited fixtures/tests. Classify a commit that touches them as
`not-runtime (IS-2)` unless it changes something the OpenCode plugin actually executes
(imported by `packages/omo-opencode/src/` or one of the four MCP packages). This is a
classification rule, not a path filter: the commit still gets a row.

**FORBIDDEN:** any hard path filter that excludes a subtree from classification
(`-- '*omo-opencode*'` only, `:(exclude)crates*`, and similar). Path scoping is allowed ONLY
to *prioritize* reading order, never to skip classification.

Classify each commit semantically against **IS-2: runtime-relevant to the OpenCode 2 host**.
Runtime-relevant means the commit changes behavior the published package executes: hooks
(5 tiers), tools, agents, skill-MCP manager, session/compaction, config chain, doctor/probe,
a `*-core` module the adapter imports, shared-skills content that ships in `dist/`, or an MCP
package.

Auto-**descartada** (no cherry-pick, reason required):

- `docs/`, `packages/web/` marketing, `changes.md` fragments, changelog-only.
- Generated bundle-input maps and regen-only commits with no behavior delta.
- Test-only churn that pins prose (forbidden to backport as prose-test pins).
- Ports for a different agent harness or a desktop/child-extension runtime that the OpenCode
  plugin does not execute: `other-harness-runtime`.

## 2) INTEGRABLE (portable - cherry-pick candidates)

Table columns: `SHA | subject | runtime surface | why portable (IS-2) | risk | cherry-pick note`.
Each row MUST name the concrete runtime surface (hook tier, tool def, session path, config
chain) and the `FORK-STRATEGY.md` cherry-pick anchor. Prefer small, isolated, tested commits
(security containment, keyword-detector/compacting restore, ToolGuard veto guards). Large
generations go here ONLY with an explicit staged plan, or move to descartada with reason
`deferred-generation`.

## 2B) ECC-INTEGRABLE (content ports - file copies, never cherry-picks)

Table columns: `ECC path@SHA | target ecc-* path | kind (new|update|gap-fill) | why it sums
(profile/router/harness fit) | parity+notice plan | risk`.

Each row MUST state: the served-body parity check (every routed name resolves to a real body
in the packed artifact - the closure contract), third-party notice handling
(`THIRD-PARTY-NOTICES.md` reconciliation), and NO prose-test pins. Prefer updates to the
routed profile and small, tested, harness-fitting additions. Anything needing another harness
or a new runtime goes to descartada with a reason, never here "to evaluate later".

## 3) DESCARTADA (discarded - with reason)

Table columns: `SHA | subject | reason (one line, cites rule)`.

Every non-portable commit in range gets a row. Reasons cite: `docs-only`, `web/marketing`,
`generated-map`, `prose-test-pin`, `not-runtime (IS-2)`, `deferred-generation`,
`other-harness-runtime`. A docs-only commit MUST appear here in every run that contains one
(proves the filter works).

ECC rows use `ECC <path>@<sha7>` as the subject prefix and cite: `ecc-other-harness`,
`ecc-installer/packaging`, `ecc-legacy-shim`, `ecc-docs/marketing`,
`ecc-non-opencode-runtime`, `ecc-docker`. At least one ECC descartada row per run with a
non-empty ECC diff (proves the ECC filter works - ECC ships weekly and most of it is not ours).

## 4) MARKER (`marker.json` - evidence dir, never committed)

The SHA fields keep their original names for schema stability: `originDevSha` is the
upstream `dev` commit the run diffs from (remote `upstream`), and `origin_dev_sha` in the
tracked idempotency marker is the same value, while `ecc_main_sha`/`ecc_version` carry the
ECC leg's recorded SHA and version (null until the first successful ECC evaluation).
```jsonc
{
  "runDate": "<YYYY-MM-DD>",
  "originDevSha": "<$shaNow full SHA>",
  "forkDevSha": "<$originDevSha full SHA (observed, never merged)>",
  "prevSha": "<previous tracked marker SHA or null>",
  "status": "success|success-empty|aborted-fetch|aborted-regression|aborted-marker-missing|aborted-version-mismatch|aborted-anchor-mismatch|aborted-workflow-mismatch|aborted-ci-unfixable",
  "anchor": {
    "pin": "1.8.1",
    "localVersion": "<package.json version>",
    "registryFloor": "<max(latest, ecc-next)>",
    "promoteJob": true
  },
  "integrable": ["<sha7>", "..."],
  "descartada": ["<sha7>", "..."],
  "eccMainSha": "<$eccShaNow full SHA>",
  "eccVersion": "<VERSION at eccMainSha or unknown>",
  "eccPrevSha": "<previous ECC SHA or null>",
  "eccStatus": "success|success-empty|aborted-fetch|aborted-regression",
  "eccIntegrable": ["skills/<name>@<sha7>", "..."],
  "eccDescartada": ["skills/<name>@<sha7>", "..."],
  "nextAction": "cherry-pick <sha7> onto chore/fork-npm-publish | port ECC <path>@<sha7> | none",
  "publish": "ran <NEXT> under ecc-next, latest untouched | skipped (<reason>)",
  "promote": "ran <NEXT>, latest <prev> -> <NEXT> | skipped (<reason>)",
  "promoteGates": {"momus": true, "oracle": true},
  "fixRounds": 0,
  "cost": { "commitsScanned": 0, "filesRead": 0, "note": "cap respected" }
}
```

### Tracked idempotency marker (`.github/upstream-sync/last-evaluated.json` on `chore/fork-npm-publish`)

This is a SEPARATE tracked artifact, committed inside the sync change set, never in the
evidence dir:

```jsonc
{
  "last_evaluated_sha": "<$shaNow full SHA>",
  "evaluated_at_utc": "<ISO-8601 UTC, trailing Z>",
  "origin_dev_sha": "<$shaNow full SHA>",
  "ecc_main_sha": "<$eccShaNow full SHA or null>",
  "ecc_version": "<VERSION at eccMainSha, unknown, or null>",
  "discarded_shas": ["<sha7>", "..."],
  "note": "advanced by upstream-weekly-sync <runDate>"
}
```

Rules: advance it on `success` and `success-empty` only. On advance, write the run's
`$eccShaNow`/`$eccVersion` into `ecc_main_sha`/`ecc_version` (null only when the ECC leg
never produced a SHA). Append newly discarded SHAs (dedupe, keep the existing order).
Leave it UNTOUCHED on any abort, including `aborted-regression` on either leg. Never
advance it before the classification tables and the gate verdicts exist for that SHA.

## 5) GATES (blocking)

1. **No merge/rebase.** Cherry-pick only, one SHA at a time onto the train worktree checked out from `chore/fork-npm-publish`. Never
   `git merge upstream/dev`, never rebase the principal, never force-push the train.
2. **No forbidden commits.** Never commit `dist/`, `.codegraph/`, `graphify-out/`,
   `.omo/evidence/` or `.omo/gates/`. Evidence and gate verdicts stay local (`#8703`).
   Never `git add -f` an evidence file.
3. **No hard-fork changes.** Never touch `repository`/`bugs`/`homepage`/`author`, the license,
   bin names, or drop `github:code-yeongyu/*` dependencies (see `FORK-STRATEGY.md` hard-fork
   boundary).
4. **No prose-test pins.** Never add tests asserting prompt/markdown wording, headings, or
   section order.
5. **Monotonicity.** Next publish version = `max(registry floor, local package.json version)
   + patch`, computed at runtime. The registry floor is `max(dist-tags.latest,
   dist-tags.ecc-next)`. ABORT publish if the proposed version `<=` the floor. Never hardcode
   a version. Unpublished local tags from any other line MUST NOT be pushed, ever.
6. **Cost cap per run:** max 30 commits classified, max 15 files deep-read
   (`git show <sha> -- <file>`) plus the ECC cap. Stop at the cap and mark
   `cost.note: "cap-hit, range truncated at <sha7>"` with the remainder carried to the next
   run.
7. **Retention:** keep the last **3 success** markers and reports in
   `.omo/evidence/<date>-upstream-weekly-sync/`; **never prune failures or aborts** (they are
   the audit trail). Pruning successes beyond 3 is allowed and is the only permitted prune.
8. **CI green + both gates true before the publish chain.** `.omo/gates/` does not exist in a
   fresh worktree: the run creates it and WRITES the verdicts itself. There is no pre-existing
   gate file to inherit and none may be assumed to pass.
9. **Publish gates do NOT authorize `latest` moves.** The 5B chain ends at `ecc-next`. Moving
   `latest` needs its own double gate (5C): published-artifact verification PLUS explicit PASS
   from momus AND oracle, each recorded as a machine artifact. No verdict file = BLOCKED
   (fail-closed).

### Gate contract (produced BY this run)

Two different decisions, two different artifact pairs. Never interchangeable:

| Decision | momus artifact | oracle artifact |
|---|---|---|
| authorizes the 5B publish chain | `.omo/gates/momus-publish.json` | `.omo/gates/oracle-publish.json` |
| authorizes the 5C `latest` move | `.omo/gates/momus-promote.json` | `.omo/gates/oracle-promote.json` |

Both pairs use the same shape; the suffix names the decision, so a publish artifact can never
be reused as a promote artifact.

Both use the identical shape:

```jsonc
{
  "gate": "momus|oracle",
  "verdict": true,
  "reasons": ["<concrete input: exit code, SHA, rule>"],
  "inputs": {
    "originDevSha": "<shaNow>",
    "typecheckExit": 0,
    "buildExit": 0,
    "shard1Exit": 0,
    "shard2Exit": 0,
    "integrableCount": 0,
    "descartadaCount": 0,
    "docsOnlyDiscarded": true,
    "monotonicity": { "floor": "<max(latest, ecc-next)>", "local": "<package.json version>", "proposedNext": "<NEXT>", "proposedTag": "v2-<NEXT>" },
    "markerPath": "<evidence marker.json>"
  }
}
```

Validation is fail-closed. `verdict` MUST be the boolean `true`; `"true"`, `1`, `null`,
missing, unparsable JSON, wrong `gate` value, empty `reasons`, or missing `inputs` = BLOCKED.
A missing file is BLOCKED, never pass. The promote pair additionally carries
`publishedVersion`, `tarballShasum`, `artifactVerified` and `latestBefore` in `inputs`.

```powershell
function Test-Gate([string]$path, [string]$gate) {
  if (-not (Test-Path $path)) { return $false }
  try { $g = Get-Content $path -Raw | ConvertFrom-Json } catch { return $false }
  if ($g.gate -ne $gate) { return $false }
  if ($g.verdict -isnot [bool]) { return $false }
  if ($g.verdict -ne $true) { return $false }
  if (-not $g.reasons) { return $false }
  foreach ($r in $g.reasons) {
    if (-not ($r -is [string]) -or [string]::IsNullOrWhiteSpace($r)) { return $false }
  }
  if (-not $g.inputs) { return $false }
  return $true
}

$publishGatesOk = (Test-Gate '.omo/gates/momus-publish.json' 'momus') -and
                  (Test-Gate '.omo/gates/oracle-publish.json' 'oracle')
if ($publishGatesOk) { "PUBLISH GATES PASS" } else { "PUBLISH BLOCKED: no valid double gate" }
```

Reviewers judge independently: momus owns structure/contract (marker complete, gates present,
no forbidden ops, no prose-test pins, cost caps respected, evidence present); oracle owns
correctness/release safety (CI truly green, monotonicity math, no generation-sized port
without a staged plan, publish plan safe, rollback path exists).

## 5B) PUBLISH CHAIN (auto at end of run - only if CI green + both publish gates true)

Runs AUTOMATICALLY in the same run when the section 5 publish gate pair is both true AND integrable
content was applied (upstream cherry-picks and/or ECC ports). Otherwise record
`publish: "skipped (<reason>)"` in the marker and STOP: no tag, no push, no publish. A
classify-only run is a valid run.

Strict order, no skipping, no reordering:

1. **merge** - apply, never `git merge`: cherry-pick integrable commits onto the checked-out
   train worktree, one SHA at a time (`git cherry-pick -x <sha>`). Apply ECC ports as file copies with parity and
   notice evidence, one atomic commit per port, never a squash blob.
2. **bump** - compute at runtime, never hardcode:

   ```powershell
   $latest  = (npm view '@herjarsa/oh-my-openagent-v2' dist-tags.latest 2>$null).Trim()
   $eccNext = (npm view '@herjarsa/oh-my-openagent-v2' dist-tags.ecc-next 2>$null).Trim()
   $local   = "$((Get-Content package.json -Raw | ConvertFrom-Json).version)".Trim()
   if ($latest -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$' -or $eccNext -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$' -or
       $local -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$') {
     throw "ABORT publish (registry floor or local version unparsable)"
   }
   $floor = @($latest, $eccNext) | Sort-Object { [version]$_ } -Descending | Select-Object -First 1
   $base  = @($floor, $local)  | Sort-Object { [version]$_ } -Descending | Select-Object -First 1
   $v = [version]$base
   $NEXT = "$($v.Major).$($v.Minor).$($v.Build + 1)"
   if ([version]$NEXT -le [version]$floor) { throw "ABORT publish (NEXT $NEXT <= floor $floor)" }
   npm version $NEXT --no-git-tag-version
   $latestBefore = $latest   # captured BEFORE the push; step 5 asserts it did not move
   ```

   Commit the bump together with the advanced tracked idempotency marker from section 4. The tag must
   point at the final commit that contains both.
3. **tag** - `git tag "v2-$NEXT"`. One tag, on the bumped commit only.
4. **push** - authenticated push of the train branch and ONLY the new tag. Authentication is
   the operator's git credential helper or `gh auth setup-git`; never paste a token into this
   file, a remote URL or the command line.

   ```powershell
   # The scheduled run works in an isolated worktree: push HEAD, not a stale local ref.
   git push fork "HEAD:refs/heads/chore/fork-npm-publish"
   if ($LASTEXITCODE -ne 0) { throw "ABORT publish (push HEAD:chore/fork-npm-publish failed)" }
   git push fork "v2-$NEXT"
   if ($LASTEXITCODE -ne 0) { throw "ABORT publish (push tag failed)" }
   ```

   Never `git push --tags`, never `--force`, never push an unpublished tag from another line.
5. **publish-fork** - the `v2-*` tag push triggers `.github/workflows/publish-fork.yml`. Its
   `publish` job publishes under dist-tag `ecc-next` (the workflow default; an explicit
   dist-tag, never implicit `latest`) using GitHub OIDC trusted publishing, and it skips a
   version that is already published under another tag. Verify with a lag-aware poll (the
   registry serves dist-tag reads from a lagging cache):

   ```powershell
   # $latestBefore was captured in step 2, before the push.
   $got = ""
   for ($i = 0; $i -lt 20; $i++) {
     $got = (npm view '@herjarsa/oh-my-openagent-v2' dist-tags.ecc-next 2>$null).Trim()
     if ($got -eq $NEXT) { break }
     Start-Sleep -Seconds 15
   }
   if ($got -ne $NEXT) { throw "ABORT publish (registry ecc-next $got != $NEXT)" }
   $latestAfter = (npm view '@herjarsa/oh-my-openagent-v2' dist-tags.latest 2>$null).Trim()
   if ($latestAfter -ne $latestBefore) { throw "ABORT publish (latest moved unexpectedly: $latestBefore -> $latestAfter)" }
   ```

ABORT the chain at the first failing step; record the reason in the marker.

FORBIDDEN in this chain: moving `latest` BY HAND (the tag-push job `verify-artifact-and-promote-latest` owns it; a manual `npm dist-tag add` is), `npm publish` by hand,
`npm dist-tag add` by hand, force-pushing, pushing more than the train branch and the one tag.

## 5C) AUTO-PROMOTE (latest - fix loop until DOUBLE PASS, publish, then promote)

Runs AUTOMATICALLY in the same run as a FIX LOOP (max 3 fix rounds per gate; round 0 is the
initial review). Goal: DOUBLE PASS -> publish the NEW version (5B) -> verify the artifact ->
re-confirm both -> promote THAT created version to `latest`. BLOCKs are fixed, re-verified and
re-reviewed, never skipped over and never forced through. Fail-closed throughout. Binding gate
order: matrix -> published-artifact (P2) -> momus+oracle re-confirm (P3) -> promote dispatch
(P4) -> dist-tag assert (P5). No step runs before the previous one passes in the SAME run; a
re-confirm BLOCK restarts at a NEW version cycle, never at the dispatch.

### Loop (rounds 0..3)

R0. Build the evidence snapshot: CI exits, classification tables, monotonicity math with
    `NEXT` computed at runtime, ECC parity plan, marker reference.
R1. Consult momus AND oracle INDEPENDENTLY with the same snapshot.
    momus judges structure/contract: marker complete, section 5 gates true, no forbidden ops, no
    prose-test pins, cost caps respected, evidence present.
    oracle judges correctness/release safety: CI truly green, monotonicity holds, no
    generation-sized port without a staged plan, publish plan safe, rollback path exists
    (the previous `latest` is still published and reinstallable).
    Each writes `.omo/gates/momus-promote.json` / `.omo/gates/oracle-promote.json` using the
    section 5 gate contract shape. A missing, unparsable or non-boolean verdict is BLOCKED.
R2. BOTH `verdict == true` -> exit the loop with DOUBLE PASS, proceed to Publish below. No 5B
    publish and no 5C execute may run on a single PASS.
R3. Any false/missing/unparsable -> take each cited reason in turn:
    - Fixable in the train (code/test/config/packaging/parity/notice fix): apply the MINIMAL
      fix, one atomic commit per fix, re-run ONLY the verification the fix affects
      (typecheck/build/test shard/artifact check), capture fresh evidence for the delta.
    - NOT fixable here (a missing API with no safe shim, a generation too large even staged,
      a fundamental design objection, an immutable published artifact): do NOT force it.
      Record `promote: "aborted (<reason>)"`, flag for owner review, END the run.
R4. Re-consult ONLY the blocking reviewer(s) with the delta (fix + fresh evidence + what
    changed). A passing verdict stands UNLESS the fix touches that reviewer's domain; then
    re-consult both. Round++.
R5. Round > 3 with any BLOCK still standing -> abort:
    `promote: "aborted (fix-loop cap-hit, blockers: ...)"`, flag the owner. NEVER a fourth
    round in the same run; leftovers carry to the next weekly run.

Preconditions checked every round before consulting: 5B has something to publish OR the
candidate is fixed and re-verified; current `latest` < `NEXT` (fresh `npm dist-tags ls`; if
`latest >= NEXT`, skip, do not loop).

### Publish, then promote THAT version (only on DOUBLE PASS)

P1. The 5B chain runs for the DOUBLE-PASSed candidate -> version `<NEXT>` published under
    `ecc-next`, registry verified `ecc-next == <NEXT>`.
P2. Published-artifact verification against the registry tarball (never local `dist`):
    temp-dir `npm pack @herjarsa/oh-my-openagent-v2@<NEXT>`; assert the file count is sane
    versus local `npm pack --dry-run`; `dist/ecc-skills|agents|commands|rules` are present and
    their counts match the build; the router marker and profile are present in the packed
    bundle; every routed name has a packed body; the served body equals the source
    (BOM-insensitive) for all routed names; an isolated install boots and the CLI reports
    `<NEXT>`. ANY failure: the published version is IMMUTABLE. Do NOT patch, retag or
    republish it. Record the failure and either open a NEW fix-loop cycle targeting
    `<NEXT>+patch` or abort with an owner flag.
P3. Pre-promote re-confirm: BOTH reviewers re-sign with the published evidence (tarball
    shasum, `ecc-next == <NEXT>`, pre-move `latest`, monotonicity). Same loop, same cap, same
    R3 rules. A BLOCK here means a NEW version cycle; never force the tag.
P4. The tag push ALREADY promoted `latest` (job `verify-artifact-and-promote-latest` runs in
    the same workflow run as the publish). ASSERT it landed instead of dispatching:

    ```powershell
    # npm answers "published" before the version is even readable, and the
    # observed window runs from a couple of minutes past twenty, so this waits
    # up to 25 minutes rather than the five it used to.
    $promoted = ""
    for ($i = 0; $i -lt 75; $i++) {
      $promoted = "$(npm view '@herjarsa/oh-my-openagent-v2' dist-tags.latest 2>$null)".Trim()
      if ($promoted -eq $NEXT) { break }
      Start-Sleep -Seconds 20
    }
    if ($promoted -ne $NEXT) { throw "ABORT promote (latest=$promoted, want $NEXT)" }
    ```

    A failed automatic promote is RECOVERABLE and is the only case that dispatches the manual
    `promote` job; record the automatic job's failure first, then remediate with
    `version=<NEXT>`, `promote_tag=latest`, `promote_cleanup=false`:

    ```powershell
    gh workflow run publish-fork.yml --ref chore/fork-npm-publish -f version=$NEXT -f promote_tag=latest -f promote_cleanup=false
    if ($LASTEXITCODE -ne 0) { throw "ABORT promote (dispatch failed)" }
    Start-Sleep -Seconds 5
    $runId = (gh run list --workflow publish-fork.yml --limit 1 --json databaseId --jq '.[0].databaseId')
    if (-not $runId) { throw "ABORT promote (no run id after dispatch)" }
    gh run watch $runId --exit-status
    if ($LASTEXITCODE -ne 0) { throw "ABORT promote (run $runId failed)" }
    ```

    Watch to success; any job failure -> record and stop.

P5. Lag-aware assert `dist-tags.latest == <NEXT>` AND the unpinned `npm view version ==
    <NEXT>`. Record `promote: "ran <NEXT>, latest <prev> -> <NEXT>"`,
    `promoteGates: {"momus": true, "oracle": true}` with the verdict paths, and
    `fixRounds: <n>`.

Preconditions before P4: 5B ran green in THIS run (`publish: ran <NEXT> under ecc-next`) with
the registry verified; published-artifact verification passed; current `latest` < `<NEXT>`;
BOTH promote verdict files exist with strict boolean `true`. A single `false`, a missing file
or a timeout -> skip with `double gate BLOCKED by <momus|oracle>: <reason>`.

FORBIDDEN in 5C: publishing or promoting on a single PASS; more than 3 fix rounds per gate in
one run; fixing a BLOCK by weakening a test or a gate instead of the code; publishing or
promoting without BOTH verdict files on disk for THAT round; promoting a version whose
artifact verification failed; promoting when `latest >= NEXT`; retagging or republishing an
immutable version; hand-run `npm dist-tag add` or `npm publish`; reusing a publish gate file
as promote authorization (different decision, different artifact).

## 6) VERIFY (before DoneClaim)

- [ ] `bun run typecheck` EXIT 0, `bun run build` EXIT 0, shard 1 EXIT 0, shard 2 EXIT 0.
      `ci-exits.json` plus the four logs and the first failure lines (when any) are in the
      evidence dir.
- [ ] `dist/index.js` and `dist/index.d.ts` exist; `assets/oh-my-opencode.schema.json` and
      `assets/omo.schema.json` are unchanged (`git diff --exit-code` EXIT 0).
- [ ] Anchor guards passed: pin, version floor and promote job. `marker.json` carries the
      `anchor` block with `pin: "1.8.1"`, the local version, the registry floor and
      `promoteJob: true`.
- [ ] `.omo/gates/momus-publish.json` and `.omo/gates/oracle-publish.json` exist with
      `verdict` as the strict boolean `true`, non-empty `reasons` and `inputs`; the validator
      prints PASS. If the promote ran, the `-promote` pair also exists and passes.
- [ ] Classification tables are in the evidence dir: at least 1 integrable or an explicit
      empty-range note, at least 1 descartada with a reason, and a docs-only descartada row
      whenever the range contains a docs-only commit.
- [ ] `marker.json` has `originDevSha` = `$shaNow`, `forkDevSha` = `$originDevSha`, a `status`
      from the section 4 vocabulary, and the ECC fields (`eccMainSha`, `eccVersion`, `eccPrevSha`, `eccStatus`).
- [ ] The 0C.1 blob pin passes: the `> Blob-SHA:` header equals the recomputed self-hash, and a
      deliberately mismatched pin or blob returns `aborted-version-mismatch`.
- [ ] `git status --short` and `git diff --stat` show only intended tracked changes: no
      `dist/`, no `.codegraph/`, no `graphify-out/`, no `.omo/evidence/`, no `.omo/gates/`,
      and no hard-fork edits.
- [ ] If the publish chain ran: the tracked `.github/upstream-sync/last-evaluated.json` on
      `chore/fork-npm-publish` was advanced in the same change set, and the registry shows `ecc-next == <NEXT>`
      with `latest` untouched by this run. If it was skipped: the marker states the reason.
- [ ] If the promote ran: the registry shows `latest == <NEXT>` and the unpinned resolve equals
      `<NEXT>`; BOTH `-promote` verdict files exist with strict `true`, `fixRounds` is
      recorded, and both re-confirms on the published evidence are present. If it was
      skipped or aborted: the marker states which round failed and which reviewer blocked.

## 7) SCHEDULE PIN

The scheduled task holds a pinned POINTER, not a copy of this procedure. The pin carries
exactly three values:

- `version`: the runbook version string, today `1.8.1`.
- `base_branch`: `chore/fork-npm-publish`.
- `runbook_path`: `.github/upstream-sync/run-prompt.md`.

The invocation delivers them on a single `SYNC-PIN` line, exactly
`SYNC-PIN version=<v> base=<branch> path=<file>`. 0C.1 compares the three values from that
line with this file's `> Version:` header, the base branch and the runbook path, and aborts
with `aborted-version-mismatch` on any disagreement, including a missing pin line.

To change behavior, bump this file's header, the 0C.1 `expected` constant and the pin in the
SAME change. A pin that names a version this file does not declare is a stale schedule, and a
file that declares a version the pin does not name is an unapproved procedure. Neither may
run. The blob pin re-pins in the SAME change: recompute it with the 0C.1 snippet (file bytes
minus the `> Blob-SHA:` line, LF-normalized) and record the value in the header. An edited
runbook whose blob was not re-pinned aborts before any fetch, classification, tag, publish
or promote.
