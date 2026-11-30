# upstream-weekly-sync — semantic full-repo run prompt (versioned)

> Version: 1.1.0 (2026-11-15) · canonical train: `scratch/merge-12` @ `0.5.5`
> (`b41c08eedbdf4fb9d7352f843ba86fa76864dd4b`, tag `v2-0.5.5` — per
> `.omo/evidence/20261115-upstream-weekly-sync/task-1-version-chain.txt`)
> · base pinned upstream `v5.0.0-beta.90` (`05dcba64b`) · strategy: `FORK-STRATEGY.md`
> cherry-pick selective (never full merge) · divergence: `V2-PORT.md`
> · key V1 surfaces: `packages/omo-opencode/src/plugin-interface.ts`,
> `packages/omo-opencode/src/testing/create-plugin-module.ts`.
> This file is the ONLY versioned artifact of the weekly run. Evidence goes to
> `.omo/evidence/<YYYYMMDD>-upstream-weekly-sync/` (local, never committed).
> v1.1.0 adds binding CI-REPAIR (§0A): fix red baseline
> (`@opencode/plugin/tui/plugin` TS2307 + `plugin-v2/*` TS2307/TS7006 per
> `.omo/evidence/20261115-upstream-weekly-sync/task-7-ci.log`) to green BEFORE
> classification, then gates re-eval MUST be true BEFORE merge→bump→tag→push→publish.

Copy everything below the line into the run session. Follow sections in order.
Abort rules override everything: on abort, stop, record the marker as FAILED,
keep evidence, do NOT tag/publish/merge.

---

## 0) FETCH (first command, abort if it fails)

```powershell
git fetch origin dev --tags
if ($LASTEXITCODE -ne 0) { throw "fetch origin dev --tags failed — ABORT run" }
$shaBefore = git rev-parse origin/dev@{1} 2>$null
$shaNow = git rev-parse origin/dev
"SHA before=$shaBefore SHA now=$shaNow"
git rev-parse "$shaNow^{commit}"  # must succeed or ABORT
```

1. If fetch fails for any reason (network, auth, non-zero exit): **ABORT the run**.
   Record marker `status: aborted-fetch`, keep prior marker untouched otherwise.
2. Verify `origin/dev` SHA **advanced or stayed** vs the SHA recorded in the
   previous success marker (`.omo/evidence/<prev-date>-upstream-weekly-sync/marker.json`).
   - If SHA is identical: still run the diff (empty expected) and record a
     `status: success-empty` marker with the same SHA.
   - If SHA **regressed** (not a descendant: `git merge-base --is-ancestor <prev> <now>`
     exits non-zero): **ABORT**, record `status: aborted-regression`.
3. Record `$shaNow` in the new marker (`originDevSha`). Every later section
   references this SHA, never a moving ref.

## 0A) CI-REPAIR (binding — fix red baseline FIRST, v1.1.0)

Red baseline (per `.omo/evidence/20261115-upstream-weekly-sync/task-7-ci.log`):
`bun run typecheck` EXIT 1 (`packages/omo-opencode/src/opencode-v2/tui-entry.ts:1:25`
TS2307 Cannot find module `@opencode/plugin/tui/plugin` + `packages/omo-opencode/src/plugin-v2/*`
TS2307 Cannot find module `@opencode/plugin` + multiple TS7006 implicit-any),
`bun run build` EXIT 1 (`build:tui` Could not resolve `@opencode/plugin/tui/plugin`).
Gates `.omo/gates/*.json` currently BOTH false, blocking merge/tag/publish.
npm `latest` 0.5.5, `next` 0.5.6 deferred.

Job spec (run in this order, record EXIT for each):

```yaml
# upstream-weekly-sync own CI (mirrors ci.yml typecheck/build + publish-fork.yml sharding; avoids full `bun test` OOM)
- name: Install dependencies
  run: bun install --frozen-lockfile --ignore-scripts
- name: Type check
  run: bun run typecheck
- name: Tests (tooling + script)  # shard 1 — serial, one process (OOM note in publish-fork.yml 60-63)
  run: bun test --timeout 30000 script postinstall.test.ts
- name: Tests (repo remainder)  # shard 2 — --path-ignore-patterns REPLACES bunfig list, so bunfig list is repeated here
  run: >
    bun test --timeout 30000
    --path-ignore-patterns 'dist/**'
    --path-ignore-patterns 'packages/web/**'
    --path-ignore-patterns 'packages/lsp-tools-mcp/**'
    --path-ignore-patterns 'packages/lsp-daemon/**'
    --path-ignore-patterns 'packages/shared-skills/upstreams/**'
    --path-ignore-patterns 'script/**'
    --path-ignore-patterns 'postinstall.test.ts'
    --path-ignore-patterns '.agents/**'
    --path-ignore-patterns 'packages/omo-config-core/**'
    .
- name: Build
  run: bun run build
- name: Verify build output
  run: |
    test -f dist/index.js || (echo "ERROR: dist/index.js not found!" && exit 1)
    test -f dist/index.d.ts || (echo "ERROR: dist/index.d.ts not found!" && exit 1)
- name: Verify generated schema artifacts are committed
  run: |
    if ! git diff --exit-code -- assets/oh-my-opencode.schema.json assets/omo.schema.json; then
      echo "::error::Committed JSON Schema artifacts are stale. Run 'bun run build:schema && bun run build:omo-schema' and commit assets/*.schema.json."
      exit 1
    fi
- name: Verify dist bundle tests
  run: bun test --timeout 20000 packages/omo-opencode/src/shared/dist-bundle-bun-globals.test.ts packages/omo-opencode/src/shared/dist-bundle-prompt-content.test.ts
```

Repair rules (binding):

1. Diagnose `bun run typecheck` + `bun run build` failures first. FIX them with
   minimal, runtime-safe changes: vendor/shim the missing `tui/plugin` module
   or fix the import in `tui-entry.ts`, add explicit types for every TS7006
   implicit-any in `plugin-v2/*`, keep blast radius to those files.
2. Re-run `bun run typecheck` + `bun run build` until BOTH EXIT 0.
3. If unfixable (missing upstream API with no safe shim): ABORT with reason
   (`status: aborted-ci-unfixable` + log excerpt), do NOT proceed.
4. ONLY after CI green proceed to §1 semantic classification, then §5 gates
   re-eval (MUST be true), then §5B strict publish chain
   (merge→bump(max(published,local)+patch)→tag `v2-0.5.6`→PAT push→publish-fork
   verifies npm version bumped).

## 1) DIFF — semantic full-repo sweep (no hard path filter)

Range: `git log <prevSha>..$shaNow --oneline` on `origin/dev`, then per-commit
`git show --stat <sha>` + targeted `git show <sha> -- <file>` for behavior files.

You MUST sweep the FULL repo, explicitly including (never excluding by path):

- `senpi-task` (child-extension-events, SessionAncestry, rpc core)
- `omo-native` (doctor/probe/skill, engine prebuilds)
- `rpc-process` (`rpc-process/handle`, manager wiring, `pi.events`)
- `session` (session-compacting, system-transform, context injector)
- `computer-use` (`packages/senpi-desktop-*`, `omo-senpi/.../components/computer-use/`)

**FORBIDDEN:** any hard path filter that excludes Senpi (`:(exclude)senpi*`,
`-- '*omo-opencode*'` only, etc.). Path scoping is allowed ONLY to *prioritize*
reading order, never to skip classification.

Classify each commit semantically against **IS-2: runtime-relevant V2+Senpi**.
Runtime-relevant = changes behavior on the OpenCode 2.0.16 host or the
Senpi/desktop runtime: hooks (5 tiers), tools (12–38 defs), agents, skill-MCP
manager, session/compaction, rpc-process relay, computer-use engine/service/tool,
config chain (`omo.jsonc`), doctor/probe. Reference `V2-PORT.md` divergence
(computer-use PORTED, rpc-process generation gap, #10439 empty-plugin note) and
`FORK-STRATEGY.md` (cherry-pick on demand, empirical V2 host fixes stay).

Auto-**descartada** (no cherry-pick, reason required):

- `docs/` `web/` `packages/web/` marketing, `changes.md` fragments, changelog-only.
- Upstream #10439 toast/empty-plugin ("load on OpenCode 2" notice redirecting to
  OmO Native) — fork leads here with the real `plugin-v2/*` bridge; nothing to backport.
- Generated bundle-input maps / regen-only commits with no behavior delta.
- Test-only churn that pins prose (forbidden to backport as prose-test pins).

## 2) INTEGRABLE (portable — cherry-pick candidates)

Table columns: `SHA | subject | runtime surface | why portable (IS-2) | risk | cherry-pick note`.
Each row MUST name the concrete runtime surface (hook tier, tool def, rpc path,
session path) and the V2-PORT/FORK-STRATEGY anchor. Prefer small, isolated,
tested commits (security containment, keyword-detector/compacting restore,
ToolGuard veto guards). Large generations (e.g. 123-file senpi-task rpc core)
go here ONLY with an explicit staged plan or move to descartada with reason
"deferred: generation too large for one cherry-pick".

## 3) DESCARTADA (discarded — with reason)

Table columns: `SHA | subject | reason (one line, cites rule)`.
Every non-portable commit in range gets a row. Reasons cite: `docs-only`,
`web/marketing`, `#10439-toast`, `generated-map`, `prose-test-pin`,
`not-runtime (IS-2)`, `deferred-generation`. A docs-only commit MUST appear here
in every run that contains one (proves the filter works).

## 4) MARKER (`marker.json` — evidence dir, never committed)

```jsonc
{
  "runDate": "<YYYY-MM-DD>",
  "originDevSha": "<$shaNow full SHA>",
  "prevSha": "<previous marker SHA or null>",
  "status": "success|success-empty|aborted-fetch|aborted-regression",
  "integrable": ["<sha7>", "..."],
  "descartada": ["<sha7>", "..."],
  "nextAction": "cherry-pick <sha7> onto scratch/merge-12 | none",
  "cost": { "commitsScanned": 0, "filesRead": 0, "note": "cap respected" }
}
```

## 5) GATES (blocking)

1. **No merge/rebase.** Cherry-pick only, one SHA at a time onto the canonical
   train (`scratch/merge-12`), never `git merge origin/dev`, never rebase train.
2. **No forbidden commits.** Never commit `dist/` `.codegraph/` `graphify-out/`
   `.omo/evidence/`. Evidence stays local (`#8703`).
3. **No hard-fork changes.** Never touch `repository/bugs/homepage/author`,
   license, bin renames, or drop `github:code-yeongyu/*` deps (see FORK-STRATEGY
   "Cuándo hacer hard-fork").
4. **No prose-test pins.** Never add tests asserting prompt/markdown wording,
   headings, or section order.
5. **Monotonicity.** Next publish tag = `max(published, local) + patch`; ABORT
   publish if proposed `<= published` (registry `latest` is floor; today floor
   is `0.5.5` → next `0.5.6` / `v2-0.5.6`). Unpublished local tags
   (`v2-0.2.5`, `v2-0.2.6`, `v2-0.5.0..v2-0.5.4`) must NOT be pushed.
6. **Cost cap per run:** max 30 commits classified, max 15 files deep-read
   (`git show <sha> -- <file>`), stop at cap and mark `cost.note: "cap-hit,
   range truncated at <sha7>"` with the remainder carried to next run.
7. **Retention:** keep last **3 success** markers+reports in
   `.omo/evidence/<date>-upstream-weekly-sync/`; **never prune failures or
   aborts** (they are the audit trail). Pruning successes beyond 3 is allowed.
8. **CI green + gates true before publish chain.** Re-evaluate
   `.omo/gates/*.json` after CI-REPAIR + classification; BOTH MUST be true
   before §5B. If either is false, stop — no merge/tag/push/publish.

## 5B) PUBLISH CHAIN (strict order — only if CI green + gates true)

Strict order, no skipping, no reordering:

1. merge (cherry-pick integrable onto `scratch/merge-12`, one SHA at a time)
2. bump (`max(published, local) + patch` → today `0.5.6`)
3. tag (`v2-0.5.6`)
4. PAT push (tags + train only; never push unpublished local tags)
5. publish-fork (verify npm version bumped: registry `latest`/`next` reflects `0.5.6`)

ABORT the chain at the first failing step; record reason in marker.

## 6) VERIFY (before DoneClaim)

- [ ] `bun run typecheck` EXIT 0 + `bun run build` EXIT 0 (CI-REPAIR green, §0A log excerpt in evidence).
- [ ] Gates re-eval BOTH true (`.omo/gates/*.json` verdicts attached).
- [ ] `git diff --stat` shows ONLY new files under `.github/upstream-sync/`
      (this prompt) — no merges, no rebases, no `dist/` noise.
- [ ] Dry-run artifact exists (Todo 3 first run):
      `.omo/evidence/20261115-upstream-weekly-sync/task-3-prompt-dryrun.md`
      with ≥1 portable + ≥1 discarded-with-reason and a docs-only discarded row.
- [ ] Marker written with `$shaNow` and status from §4 vocabulary.
- [ ] If publish chain ran: npm version bump verified (registry shows `0.5.6`).
