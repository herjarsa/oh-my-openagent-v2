# upstream-weekly-sync — semantic full-repo run prompt (versioned v1.5.1)

> Version: 1.5.1 (2026-12-03) · canonical train: `scratch/merge-12` @ `0.5.5`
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
> v1.2.0 adds the ECC leg (§0B, §2B): track affaan-m/ECC the same selective
> way — content roots only, router-profile first, everything else must prove
> it sums to the fork. ECC leg failures abort ONLY the ECC leg, never the
> upstream leg.
> v1.3.0 closes the loop: when gates are true AND integrable content was
> applied, the run EXECUTES the §5B publish chain itself (GitHub tag push +
> npm publish under ecc-next) instead of stopping at classification.
> `latest` is NEVER moved by this run — that stays an explicit, owner-approved
> promote. All versions are computed at runtime; nothing is hardcoded.
> v1.4.0 adds §5C AUTO-PROMOTE: after a green §5B publish, the run verifies the
> PUBLISHED artifact and asks momus AND oracle independently; `latest` moves
> only on DOUBLE PASS with both verdicts on file. Any single BLOCK (or missing
> verdict) aborts the promote — the ecc-next release stands as-is.
> v1.5.0 turns the gate into a FIX LOOP: BLOCKs are fixed, re-verified and
> re-reviewed (max 3 fix rounds per gate, then abort + owner flag). Sequence is
> DOUBLE PASS → publish NEW version (§5B) → verify artifact → re-confirm both
> → promote THAT version to latest. Never publish/promote on a single PASS,
> never retag an immutable version.
> v1.5.1 changes NOTHING normative: same rules as v1.5.0, version bumped
> because the scheduled task now holds a PINNED POINTER to this file (not a
> pasted copy — the 20k schedule-prompt limit made copies diverge). To change
> behavior, bump this version AND the pin. If invoked with a mismatched pin,
> ABORT with status aborted-version-mismatch.

Executable runbook starts below the line. When invoked via the schedule pointer, read THIS FILE from the worktree — do not rely on a pasted copy. Follow sections in order.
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
   re-eval (MUST be true), then §5B auto publish chain (merge→runtime-computed
   bump→tag→PAT push→publish-fork verifies npm version bumped; versions are
   NEVER hardcoded).

## 0B) ECC-FETCH (second source — aborts ONLY the ECC leg)

ECC upstream: `https://github.com/affaan-m/ECC` (MIT, skills/agents/commands/rules
vendor source of our `packages/shared-skills/ecc-*`). Track it with the same
fetch→diff→classify→marker discipline, but as file-content ports, never merges
(ECC is not our history; cherry-pick does not apply).

```powershell
git remote add ecc https://github.com/affaan-m/ECC.git 2>$null
git fetch ecc main --tags
if ($LASTEXITCODE -ne 0) { throw "fetch ecc main --tags failed — ABORT ECC leg only (upstream leg continues)" }
$eccShaNow = git rev-parse ecc/main
$eccVersion = git show "$eccShaNow:VERSION"  # e.g. 2.2.3
"ECC SHA=$eccShaNow VERSION=$eccVersion"
```

1. Compare `$eccShaNow` vs the previous success marker''s `eccMainSha`.
   Identical SHA: record ECC leg `status: success-empty` (still run the
   four-root diff, empty expected). Regressed SHA (not a descendant):
   **ABORT the ECC leg only**, record `eccStatus: aborted-regression`.
2. Record `$eccShaNow` + `$eccVersion` in the new marker. Every ECC row
   references this SHA + version, never a moving ref.
3. SCOPE (hard boundary, the anti-noise rule): `skills/`, `agents/`,
   `commands/`, `rules/` at the ECC SHA, diffed against our
   `packages/shared-skills/ecc-{skills,agents,commands,rules}`.
   Priority order: (a) our 37-name router profile — served-body parity is
   the closure contract (0.5.7 shipped names without bodies; never again);
   (b) gap skills that fit the OpenCode harness; (c) security/research
   hardening that arrives with tests. Everything else must prove it sums.
4. Auto-**descartada** ECC (reason required, §3 vocabulary):
   `ecc-other-harness` (adapters/installers for Claude/Codex/Cursor/Gemini/
   Zed/Kimi/…, `install.sh/ps1`, `ecc-universal` packaging),
   `ecc-legacy-shim` (`legacy-command-shims/`, we carry none),
   `ecc-docs/marketing` (`docs/`, website assets, sponsors, CHANGELOG-only),
   `ecc-non-opencode-runtime` (anything needing a non-OpenCode runtime),
   `ecc-docker`.
5. Cap (ECC leg has its own, smaller budget): max 15 skills scanned, max 5
   deep-reads (`git show <eccSha>:<path>`) per run; remainder carries over
   with `cost.note: "ecc-cap-hit, remainder carried"`.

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

## 2B) ECC-INTEGRABLE (content ports — file copies, never cherry-picks)

Table columns: `ECC path@SHA | target ecc-* path | kind (new|update|gap-fill) | why it sums (profile/router/harness fit) | parity+notice plan | risk`.
Each row MUST state: the served-body parity check (routed name resolves to a
real body in the packed artifact — the 0.5.7 lesson), third-party notice
handling (the docs/legal reconciliation lesson), and NO prose-test pins.
Prefer updates to the 37-name profile and small, tested, harness-fitting
additions. Anything needing another harness or a new runtime goes to
descartada with reason, never here "to evaluate later".

## 3) DESCARTADA (discarded — with reason)

Table columns: `SHA | subject | reason (one line, cites rule)`.
Every non-portable commit in range gets a row. Reasons cite: `docs-only`,
`web/marketing`, `#10439-toast`, `generated-map`, `prose-test-pin`,
`not-runtime (IS-2)`, `deferred-generation`. A docs-only commit MUST appear here
in every run that contains one (proves the filter works).

ECC rows use `ECC <path>@<sha7>` as the subject prefix and cite:
`ecc-other-harness`, `ecc-installer/packaging`, `ecc-legacy-shim`,
`ecc-docs/marketing`, `ecc-non-opencode-runtime`, `ecc-docker`.
At least one ECC descartada row per run with a non-empty ECC diff (proves the
ECC filter works — ECC ships weekly and most of it is not ours).

## 4) MARKER (`marker.json` — evidence dir, never committed)

```jsonc
{
  "runDate": "<YYYY-MM-DD>",
  "originDevSha": "<$shaNow full SHA>",
  "prevSha": "<previous marker SHA or null>",
  "status": "success|success-empty|aborted-fetch|aborted-regression",
  "integrable": ["<sha7>", "..."],
  "descartada": ["<sha7>", "..."],
  "eccMainSha": "<$eccShaNow full SHA>",
  "eccVersion": "<VERSION at eccMainSha, e.g. 2.2.3>",
  "eccStatus": "success|success-empty|aborted-fetch|aborted-regression",
  "eccIntegrable": ["skills/<name>@<sha7>", "..."],
  "eccDescartada": ["skills/<name>@<sha7>", "..."],
  "nextAction": "cherry-pick <sha7> onto scratch/merge-12 | port ECC <path>@<sha7> | none",
  "publish": "ran <NEXT> under ecc-next, latest untouched | skipped (<reason>)",
  "promote": "ran <NEXT>, latest <prev> -> <NEXT> | skipped (<reason>)",
  "promoteGates": {"momus": true, "oracle": true},
  "fixRounds": 0,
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
   publish if proposed `<= published` (registry `latest` is floor; compute
   floor and NEXT at runtime, never hardcode versions). Unpublished local tags
   (`v2-0.2.5`, `v2-0.2.6`, `v2-0.5.0..v2-0.5.4`, or any other local-only tag) must NOT be pushed.
6. **Cost cap per run:** max 30 commits classified, max 15 files deep-read
   (`git show <sha> -- <file>`), stop at cap and mark `cost.note: "cap-hit,
   range truncated at <sha7>"` with the remainder carried to next run.
7. **Retention:** keep last **3 success** markers+reports in
   `.omo/evidence/<date>-upstream-weekly-sync/`; **never prune failures or
   aborts** (they are the audit trail). Pruning successes beyond 3 is allowed.
8. **CI green + gates true before publish chain.** Re-evaluate
   `.omo/gates/*.json` after CI-REPAIR + classification; BOTH MUST be true
   before §5B. If either is false, stop — no merge/tag/push/publish.
9. **Publish gates do NOT authorize `latest` moves.** The §5B chain ends at
   `ecc-next`. Moving `latest` needs its own double gate (§5C): published-
   artifact verification PLUS explicit PASS from momus AND oracle, each
   recorded as a machine artifact. No verdict file = BLOCKED (fail-closed).

## 5B) PUBLISH CHAIN (auto at end of run — only if CI green + gates true)

Runs AUTOMATICALLY in the same run when §5 gates re-eval is BOTH true AND
integrable content was applied (upstream cherry-picks and/or ECC ports).
Otherwise record `publish: "skipped (<reason>)"` in the marker and STOP —
no tag, no push, no publish (a classify-only run is a valid run).

Strict order, no skipping, no reordering:

1. merge — cherry-pick integrable onto `scratch/merge-12`, one SHA at a time;
   apply ECC ports as file copies with parity+notice evidence, one atomic
   commit per port, never a squash blob.
2. bump — compute at runtime, never hardcode:
   `NEXT = max(npm latest, local package.json version) + patch`.
   Refuse if `NEXT <= published`.
3. tag — `v2-<NEXT>`.
4. PAT push — the train branch + the new tag ONLY. Never push unpublished
   local tags from other lines.
5. publish-fork — the `v2-*` tag push triggers publish-fork, which publishes
   under `ecc-next` (explicit dist-tag, never implicit `latest`) and asserts
   the guard-skip on already-published versions. Verify the registry shows
   `ecc-next == <NEXT>` and `latest` UNTOUCHED by this run.

ABORT the chain at the first failing step; record reason in marker.

FORBIDDEN in this chain: moving `latest` (explicit, owner-approved promote via
the `promote` job only, never part of the weekly run), `npm publish` by hand,
`npm dist-tag add` by hand.

## 5C) AUTO-PROMOTE (latest — fix loop until DOUBLE PASS, then publish, then promote)

Runs AUTOMATICALLY in the same run as a FIX LOOP (max 3 fix rounds per gate;
round 0 = initial review). Goal: DOUBLE PASS → publish NEW version (§5B) →
verify artifact → re-confirm both → promote THAT created version to latest.
BLOCKs are fixed, re-verified and re-reviewed — never skipped over, never
forced through. Fail-closed throughout.

### Loop (rounds 0..3):

R0. Build the evidence snapshot (CI exits, classification tables, monotonicity
    math with NEXT computed at runtime, ECC parity plan, marker reference).
R1. Consult momus AND oracle INDEPENDENTLY with the same snapshot.
    momus judges structure/contract: marker complete, §5 gates true, no
    forbidden ops, no prose-test pins, cost caps respected, evidence present.
    oracle judges correctness/release-safety: CI truly green, monotonicity
    holds, no generation-sized port without staged plan, publish plan safe,
    rollback path exists (previous `latest` still published, reinstallable).
    Each writes its machine artifact (`.omo/gates/momus-promote.json`,
    `oracle-promote.json`: `{"gate": ..., "verdict": true|false,
    "reasons": [...], "inputs": {...}}` — booleans strict; unparsable,
    missing, or string verdict = BLOCKED).
R2. BOTH `verdict == true` → exit loop with DOUBLE PASS, proceed to Publish
    below. No §5B publish and no §5C execute may run on a single PASS.
R3. Any false/missing/unparsable → take each cited reason in turn:
    - Fixable in the train (code/test/config/packaging/parity/notice fix):
      apply the MINIMAL fix, one atomic commit per fix, re-run ONLY the
      verification the fix affects (typecheck/build/test shard/artifact
      check), capture fresh evidence for the delta.
    - NOT fixable here (missing upstream API with no safe shim, generation
      too large even staged, fundamental design objection, immutable
      published artifact): do NOT force it — record
      `promote: "aborted (<reason>)"`, flag for owner review, END the run.
R4. Re-consult ONLY the blocking reviewer(s) with the delta (fix + fresh
    evidence + what changed); a passing verdict stands UNLESS the fix touches
    that reviewer''s domain — then re-consult both. Round++.
R5. Round > 3 with any BLOCK still standing → abort:
    `promote: "aborted (fix-loop cap-hit, blockers: ...)"`, flag owner.
    NEVER a 4th round in the same run; leftovers carry to next weekly run.

Preconditions checked every round before consulting: §5B has something to
publish OR the candidate is fixed and re-verified; current `latest` < NEXT
(fresh `npm dist-tags ls` — if `latest >= NEXT`, skip, do not loop).

### Publish, then promote THAT version (only on DOUBLE PASS):

P1. §5B chain runs for the DOUBLE-PASSed candidate → version `<NEXT>`
    published under `ecc-next`, registry verified `ecc-next == <NEXT>`.
P2. Published-artifact verification (AC10-style on the registry tarball —
    counts, bodies, served==source, CLI boots `<NEXT>`). FAIL → the published
    version is IMMUTABLE: do NOT patch, retag, or republish it. Record and
    either open a NEW fix-loop cycle targeting `<NEXT>+patch` or abort with
    owner flag.
P3. Pre-promote re-confirm: BOTH reviewers re-sign with the published
    evidence (tarball shasum, `ecc-next == <NEXT>`, pre-move `latest`,
    monotonicity). Same loop, same cap, same R3 rules. A BLOCK here means a
    NEW version cycle — never forcing the tag.
P4. Dispatch publish-fork `promote` (`version=<NEXT> promote_tag=latest`,
    no cleanup). Watch to success; any job failure → record and stop.
P5. Lag-aware assert `dist-tags.latest == <NEXT>` AND unpinned
    `npm view version == <NEXT>`. Record `promote: "ran <NEXT>, latest
    <prev> -> <NEXT>"`, `promoteGates: {"momus": true, "oracle": true}`
    with verdict paths, `fixRounds: <n>`.

1. **§5B ran green in THIS run** (`publish: ran <NEXT> under ecc-next`) with
   registry verified `ecc-next == <NEXT>`. No §5B publish this run → skip
   (`nothing published to promote`).
2. **Published-artifact verification (AC10-style, against the registry tarball,
   never local dist):** temp-dir `npm pack @herjarsa/oh-my-openagent-v2@<NEXT>`,
   then assert: file count sane vs local `npm pack --dry-run`; ECC roots
   present (`dist/ecc-skills|agents|commands|rules` counts match the build);
   router marker + profile present in the packed bundle; every routed name has
   a packed body; served body == source (BOM-insensitive) for all routed
   names; isolated install boots and CLI reports `<NEXT>`. ANY failure →
   skip (`artifact verification FAILED`) — and flag for owner review.
3. **Monotonicity:** current `latest` < `<NEXT>` (fresh `npm dist-tags ls`).
   If `latest >= <NEXT>` → skip (`latest already ahead`).
4. **Double gate — momus AND oracle, INDEPENDENT, both on file:**
   consult each reviewer as a subagent with the SAME evidence snapshot
   (published version + tarball shasum, artifact-verification results,
   `ecc-next == <NEXT>` proof, `latest` pre-move value, monotonicity math,
   marker reference). momus judges structure/contract: marker complete, §5
   gates true, no forbidden ops, evidence present. oracle judges
   correctness/release-safety: artifact verified, publish chain green,
   promote target exactly `<NEXT>`, rollback path exists (previous `latest`
   still published and reinstallable).
   Each writes a machine artifact (`.omo/gates/momus-promote.json`,
   `oracle-promote.json`: `{"gate": ..., "verdict": true|false,
   "reasons": [...], "inputs": {...}}` — booleans strict, fail-closed:
   unparsable/missing/string verdict = BLOCKED).
   BOTH `verdict == true` REQUIRED. A single `false`, missing file, or
   timeout → skip (`double gate BLOCKED by <momus|oracle>: <reason>`).

ONLY then execute, in order:

5. Dispatch publish-fork `promote` job: `version=<NEXT> promote_tag=latest`
   (no cleanup). Watch to success; any job failure → record and stop.
6. Assert post (lag-aware poll, same retry as §5B): `dist-tags.latest ==
   <NEXT>` AND unpinned `npm view version == <NEXT>`.
7. Record in marker: `promote: "ran <NEXT>, latest <prev> -> <NEXT>"` +
   `promoteGates: {"momus": true, "oracle": true}` with verdict file paths.

FORBIDDEN in §5C: publishing/promoting on a single PASS; more than 3 fix
rounds per gate in one run; fixing a BLOCK by weakening a test or a gate
instead of the code; publishing/promoting without BOTH verdict files on disk
for THAT round; promoting a version whose artifact verification failed;
promoting when `latest >= NEXT`; retagging or republishing an immutable
version; hand-run `npm dist-tag add` / `npm publish`; reusing §5 publish gate
files as promote authorization (different decision, different artifacts).

## 6) VERIFY (before DoneClaim)

- [ ] `bun run typecheck` EXIT 0 + `bun run build` EXIT 0 (CI-REPAIR green, §0A log excerpt in evidence).
- [ ] Gates re-eval BOTH true (`.omo/gates/*.json` verdicts attached).
- [ ] `git diff --stat` shows ONLY new files under `.github/upstream-sync/`
      (this prompt) — no merges, no rebases, no `dist/` noise.
- [ ] Dry-run artifact exists (Todo 3 first run):
      `.omo/evidence/20261115-upstream-weekly-sync/task-3-prompt-dryrun.md`
      with ≥1 portable + ≥1 discarded-with-reason and a docs-only discarded row.
- [ ] Marker written with `$shaNow` and status from §4 vocabulary, PLUS
      `eccMainSha`/`eccVersion`/`eccStatus` from the §0B vocabulary
      (ECC leg ran or is recorded as aborted-fetch/aborted-regression).
- [ ] If publish chain ran: registry shows `ecc-next == <NEXT>` (computed at
      runtime) and `latest` untouched by this run; if skipped: marker states
      the reason.
- [ ] If promote ran: registry shows `latest == <NEXT>` AND unpinned resolve
      `== <NEXT>`; BOTH verdict files exist with `verdict == true` (boolean
      strict), `fixRounds` recorded, BOTH re-confirms on the published evidence
      present. If skipped/aborted: marker states which round failed, which
      reviewer blocked (if any).
