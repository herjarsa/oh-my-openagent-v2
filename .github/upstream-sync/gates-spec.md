# upstream-weekly-sync — momus+oracle gates spec (Todo 8)

> Version: 1.0.0 (2026-11-15) · Scope: `.omo/gates/` evidence only (Commit N, never committed) + this spec doc under `.github/upstream-sync/`.
> Run prompt: `.github/upstream-sync/run-prompt.md` · CI baseline: `.omo/evidence/20261115-upstream-weekly-sync/task-7-ci.log` (typecheck EXIT 1, build EXIT 1) · PR automation: `create-sync-pr.sh` / `create-sync-pr.ps1`.
> Rule: gates are machine artifacts. No merges, no tag pushes, no gate commits. `dist/` `.codegraph/` untouched.

## 1) Gate files (local only, NEVER committed)

- `.omo/gates/momus.json` — structural / classification gate (reviewer: momus).
- `.omo/gates/oracle.json` — correctness / release-safety gate (reviewer: oracle).
- Evidence mirror (audit trail): `.omo/evidence/<YYYYMMDD>-upstream-weekly-sync/task-8-gates.json` contains both verdicts + inputs snapshot.
- Local `.omo/gates/*.json` copies are working copies for the merge-gate script; the evidence file is the record.
- Forbidden: `git add .omo/gates/` or `.omo/evidence/` (see run-prompt §5.2 + `#8703`). Verify with `git diff --stat` / `git status --short` showing no staged gates.

## 2) Schema (both files, identical shape)

```jsonc
{
  "$schema": "upstream-sync-gate-v1",
  "gate": "momus | oracle",       // which reviewer produced this file
  "verdict": false,               // boolean, REQUIRED. true = PASS, false = BLOCKED. No strings, no null.
  "reasons": ["..."],             // string[], REQUIRED, min 1 item when verdict=false. Each reason cites a concrete input (exit code, SHA, rule).
  "inputs": {
    "typecheckExit": 1,           // integer exit code from `bun run typecheck` (task-7 §2a)
    "buildExit": 1,               // integer exit code from `bun run build` (task-7 §2b)
    "shardSampleExit": 0,         // integer exit code from `bun test --timeout 30000 script postinstall.test.ts` (task-7 §2c)
    "schemaFreshnessExit": 0,     // integer exit code from `git diff --exit-code -- assets/*.schema.json` (task-7 §2d)
    "ciLog": ".omo/evidence/20261115-upstream-weekly-sync/task-7-ci.log",
    "integrableCount": 3,         // from task-3 dryrun (c487cf2, 719e35a, 39c7d3f)
    "descartadaCount": 2,         // from task-3 dryrun (800b71c docs-only, b0b867b generated-map)
    "docsOnlyDiscarded": true,    // 800b71c present in descartada — proves filter works
    "monotonicity": {
      "published": "0.5.5",       // npm latest per task-1 §3
      "localCanonical": "0.5.5",  // scratch/merge-12 package version per task-1 §5
      "proposedNext": "0.5.6",    // max(published,local)+patch
      "proposedTag": "v2-0.5.6",
      "abortIfProposedLtePublished": true
    },
    "originDevSha": "d0e350c3f51ae8a29abb4292455168bd04a97dab",
    "markerSha": "d0e350c3f51ae8a29abb4292455168bd04a97dab"
  },
  "evaluatedAtUtc": "2026-11-15T...",
  "runDate": "2026-11-15"
}
```

Validation rules:

- `verdict` MUST be boolean. `verdict: "false"` / `0` / `null` = invalid, treated as BLOCKED.
- `reasons` MUST be array of non-empty strings. Empty when `verdict=false` = invalid, treated as BLOCKED.
- `inputs.typecheckExit` / `buildExit` MUST be integers. Missing = treat as 1 (fail-closed).
- Any consumer MUST fail-closed: unparsable JSON, missing field, or wrong type => BLOCKED.

## 3) Evaluation inputs (what each gate checks)

### 3a) CI exits (from task-7-ci.log §3 — current baseline RED)

| Input | Baseline 2026-11-15 | Gate rule |
|-------|---------------------|-----------|
| `typecheckExit` | 1 (`TS2307 @opencode/plugin`, `TS7006` in `plugin-v2/*`) | `== 0` required for PASS. Non-zero => verdict false, reason cites `typecheck EXIT 1`. |
| `buildExit` | 1 (`build:tui Could not resolve @opencode/plugin/tui/plugin`) | `== 0` required for PASS. Non-zero => verdict false, reason cites `build EXIT 1`. |
| `shardSampleExit` | 0 (714 pass) | Informational; does NOT override typecheck/build red. |
| `schemaFreshnessExit` | 0 | Informational; does NOT override typecheck/build red. |

Current baseline is RED, so BOTH gates MUST be `verdict: false` (red blocks merge/tag/publish — proof of §5).

### 3b) IS-2 classification quality (from task-3 dryrun + run-prompt §§1-3)

- `integrableCount >= 1` with each row naming runtime surface + IS-2 anchor (hook tier, tool def, rpc path, session path; cites `V2-PORT.md` / `FORK-STRATEGY.md`).
- `descartadaCount >= 1` with one-line rule cite (`docs-only | web/marketing | #10439-toast | generated-map | prose-test-pin | not-runtime (IS-2) | deferred-generation`).
- `docsOnlyDiscarded == true` (docs-only commit `800b71c` appears in descartada — proves filter works, run-prompt §3).
- No hard path filter excluding Senpi (run-prompt §1 FORBIDDEN). Violation => verdict false.
- momus owns this check (structural). Oracle re-checks only that classification does not smuggle a generation-sized cherry-pick without a staged plan (run-prompt §2: 123-file senpi-task rpc core needs explicit plan or `deferred-generation`).

### 3c) Monotonicity (from task-1 §5 + run-prompt §5.5)

- `published = 0.5.5` (npm latest), `localCanonical = 0.5.5` (scratch/merge-12), `proposedNext = 0.5.6`, `proposedTag = v2-0.5.6`.
- Rule: `next = max(published, local) + patch`; ABORT publish if `proposed <= published`.
- Unpublished local tags (`v2-0.2.5`, `v2-0.2.6`, `v2-0.5.0..v2-0.5.4`) MUST NOT be pushed.
- Oracle owns this check (release safety). Violation or `proposed <= published` => verdict false.

## 4) Reviewer responsibilities

- **momus** (structural / contract): schema shape valid, CI exits read correctly from task-7 log, IS-2 tables meet §§1-3 column + reason-cite requirements, no forbidden commits (`dist/` `.codegraph/` `graphify-out/` `.omo/evidence/`), no hard-fork changes, no prose-test pins, cost cap respected (max 30 commits / 15 files). Any breach => `verdict: false`.
- **oracle** (correctness / release safety): typecheck/build red correctly blocks, monotonicity holds (`0.5.6 > 0.5.5`), canonical train is `scratch/merge-12 @ 0.5.5` (not stale `chore/fork-npm-publish @ 0.4.2`), no generation-sized cherry-pick without staged plan, merge/tag/publish chain safe. Any breach => `verdict: false`.

Both gates are INDEPENDENT and BOTH must be `true` to proceed. One false => BLOCKED.

## 5) Strict order (binding — no skipping, no reordering)

```text
gate (momus.json + oracle.json BOTH verdict:true)
  -> merge (gh pr merge --merge, ONLY the sync PR onto scratch/merge-12; NEVER git merge origin/dev, NEVER rebase train)
  -> bump (npm version patch => 0.5.6, or explicit version; mismatch guard per task-1 §4)
  -> tag (git tag v2-0.5.6 on the bumped commit ONLY; NEVER push unpublished v2-0.2.5/v2-0.2.6/v2-0.5.0..v2-0.5.4)
  -> push (git push tag v2-0.5.6 => triggers publish-fork.yml => npm publish --provenance via OIDC)
```

- Merge gate script reads BOTH gate files, requires `verdict == true` (boolean strict) in each. Else prints `BLOCKED` and exits non-zero WITHOUT running any `gh` / `git push` / `npm` command.
- Happy-path simulation (both true) prints `WOULD-MERGE: gh pr merge --merge ...` but DOES NOT execute it in Todo 8 (dry-run only).
- Real `gh pr merge --merge` lives in a later Todo AFTER green CI; Todo 8 proves the red path blocks and the green path would route correctly.

## 6) Red-block proof (this run — Todo 8, 2026-11-15)

- Inputs: `typecheckExit=1`, `buildExit=1` per task-7-ci.log §§2a-2b/§3.
- Expected: `momus.verdict=false` (reasons cite typecheck/build EXIT 1 + structural hold), `oracle.verdict=false` (reasons cite typecheck/build EXIT 1 + release-safety hold).
- Merge dry-run with these files MUST print `BLOCKED` and exit non-zero, with zero `gh`/`git push` invocations.
- Happy-path fixture (temp copies with both `verdict:true`) MUST print `WOULD-MERGE` with the exact `gh pr merge --merge` command echoed, still without executing it.
- Evidence: `.omo/evidence/20261115-upstream-weekly-sync/task-8-gates.json` (+ `task-8-merge-dryrun.log`).

## 7) VERIFY (before DoneClaim)

- [ ] This spec exists: `.github/upstream-sync/gates-spec.md`.
- [ ] Evidence JSON exists with BOTH verdicts boolean `false` + non-empty `reasons[]` citing red CI (`typecheck/build EXIT 1`).
- [ ] Local `.omo/gates/momus.json` + `oracle.json` copies match evidence verdicts.
- [ ] Dry-run log shows `BLOCKED` (red) + `WOULD-MERGE` simulation (green fixture, not executed).
- [ ] `git status --short` shows ONLY this spec as new tracked file; gates/evidence untracked-or-ignored, never staged; no `gh pr merge` run, no tags pushed, `dist/` `.codegraph/` untouched.
