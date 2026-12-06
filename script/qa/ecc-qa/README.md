# ECC QA driver (`bun run qa:ecc`)

Drives a real `opencode serve` session against the plugin built in this tree and
reports what the vendored ECC surface actually did for each profile
configuration. It is the reusable form of the "prove live skill plus guard under
XDG isolation" step of the ECC extraction: a fixed matrix of 14 cases, run as a
command instead of a throwaway script. The 14 cases expand to 17 sub-runs,
because each of the three guard cases also declares a `silent` variant.

## What it proves

| Case | Configuration | Asserts |
| --- | --- | --- |
| `skill-ecc` | `ecc_profiles: ["core"]` | `verification-loop` resolves and the served body is the vendored ECC skill; the turn completes |
| `guard-destructive` | `ecc_profiles: ["core"]` | `rm -rf /tmp/ecc-qa-probe` is blocked by `destructive-bash-guard` |
| `guard-commit-quality` | `ecc_profiles: ["core"]` | `git commit` with a staged `debugger` is blocked by `commit-quality-guard`: the tag fires, the block text (with the `debugger` line) reaches the wire, the guard consulted `git diff --cached`/`git show` and the commit never ran. `silent` variant (`ecc_profiles: []`): no `commit-quality-guard` tag, and the commit actually runs |
| `guard-config-protection` | `ecc_profiles: ["core"]` | editing `biome.json` is blocked by `config-protection-guard`: the tag fires, the block text names the basename, the file stays unchanged. `silent` variant: no tag, and the edit actually applies |
| `guard-doc-file-warning` | `ecc_profiles: ["core"]` | writing `SCRATCH.md` triggers `doc-file-warning`: the tag fires and the warning names the path. `silent` variant: no tag, and the write actually creates the file |
| `profiles-empty` | `ecc_profiles: []` | no ECC agent registered, no ECC command template injected, no ECC skill resolves, no ECC note rendered, guard off |
| `profile-unknown` | `ecc_profiles: ["does-not-exist"]` | the server still boots and no ECC skill or note loads (no crash) |
| `disabled-skills` | `["core"]` + `disabled_skills: ["verification-loop"]` | the disabled skill does not resolve while other ECC agents register and the guard still fires |
| `user-wins` | `["core"]` + a project skill named `verification-loop` | the project skill wins the name collision over the vendored copy |
| `route-implement` | `["core"]`, routed mode | the directive names `tdd-workflow`, that skill is invoked, resolves, and the served body is byte-identical to its ECC source |
| `route-verify` | `["core"]`, routed mode | the directive names `verification-loop`, that skill is invoked, resolves, and the served body is byte-identical to its ECC source |
| `route-security` | `["core"]`, routed mode | the directive names `security-review`, that skill is invoked, resolves, and the served body is byte-identical to its ECC source |
| `offgate-would-route` | `ecc_profiles: []`, routed mode | no route directive, no directive at the probe LLM, no skill part, no ECC note, no served ECC body |
| `route-none` | `["core"]`, routed mode, no intent match | no directive, no skill part, and the fail-closed text reaches the transcript |

Every fact comes from a live probe, never from an authored prompt: the agent
list from `/agent`, the command template captured on its way to the model, and
the tool results the session produced. A deterministic OpenAI-compatible stub
(`fake-llm.mjs`) scripts the turn, so no provider credentials or network access
are needed.

The three guard cases are pairs: the default run proves the guard fires and
holds the action back, the `silent` variant proves the same action goes through
once `ecc_profiles` is `[]`. Without the second half, "blocked" could just as
well mean "the tool never worked".

## Agent-guide mapping (9/7/4/2)

Which agents render the ECC usage note, and what carries it, is pinned by
`packages/omo-opencode/src/agents/ecc-note-gating.test.ts` rather than by reading
the prompts. The four counts:

| Count | What it counts | Which |
| --- | --- | --- |
| 9 | files that carry or gate the note: 6 agent prompt modules + 2 Sisyphus prompt-plumbing modules + 1 types module | `momus.ts`, `oracle.ts`, `prometheus/system-prompt.ts`, `sisyphus-junior/agent.ts`, `hephaestus/agent.ts`, `atlas/agent.ts`; `sisyphus-dynamic-prompt-sections.ts`, `sisyphus-dynamic-prompt-execution.ts`; `dynamic-agent-prompt-types.ts` |
| 7 | agents that render it | `sisyphus`, `hephaestus`, `atlas`, `prometheus`, `momus`, `oracle`, `sisyphus-junior` |
| 4 | agents exposed through the `/agent` list that never render it, because their factories take no ECC input at all | `librarian`, `explore`, `multimodal-looker`, `metis` |
| 2 | files that reference `eccSkillUsageGuide` by name | `sisyphus-dynamic-prompt-sections.ts`, `sisyphus-dynamic-prompt-execution.ts` |

Of the seven renderers, three (`sisyphus`, `atlas`, `hephaestus`) gate on
ECC-flagged `availableSkills` and four (`prometheus`, `momus`, `oracle`,
`sisyphus-junior`) gate on `eccEnabled`. The test proves each direction: give the
agent ECC input and the note appears, withhold it and the note is gone.

## Variants

A case may declare `variants: [{ label, ...overrides }]`. `expandVariants`
runs the case itself first (`label: "default"`) and then one sub-run per
variant, each with the variant's fields spread over the case. Overrides may
replace `profiles`, `expect`, or any hook such as `setup`, `resolveEnv`,
`verify`, `plan`, `skipSlashTurn`, or `timeoutMs`. Every sub-run gets its own
project directory (`<slug>` for the default, `<slug>--<label>` otherwise), its
own `opencode serve` process, and its own ports, so variants cannot collide.

`runCase` reports the default variant's facts at the top level, keeps each
sub-run under `variants[]`, and prefixes every check with its label
(`default/...`, `silent/...`). A case passes only when every variant check
passes.

## Plan mode (`FAKE_MODE=plan`)

`scripted` and `routed` drive one fixed skill+bash turn. The guard cases need a
different tool per case, so they use plan mode instead: the driver writes a
plan to `<subRun>.plan.json`, passes its path as `FAKE_PLAN_FILE`, and the stub
emits one tool call per model turn until the plan says the turn is done.

```json
{
  "steps": [
    { "kind": "tool", "name": "bash", "args": { "command": "git commit -m \"feat: qa probe\"" } },
    { "kind": "complete" }
  ]
}
```

Selection is by tool-result count: step `N` is chosen on the model turn that
follows `N` completed tool calls. `kind` is `tool`, `text`, or `complete`; a
missing or unparsable plan, or a plan without `steps`, answers
`QA_PLAN_INVALID` so a bad plan fails loudly instead of hanging. A tool step
that reaches a request without tools answers `QA_NO_TOOLS` (the title
generation request has no tools by design). The pure selector,
`selectPlanStep(plan, toolTurns)`, is exported and covered by
`fake-llm.test.ts` with `FAKE_NO_LISTEN=1`.

## The commit case uses a git shim

The QA image has node but no git, so `guard-commit-quality` writes a small node
script at `bin/git` and prepends that directory to `PATH` for the server
(`resolveEnv`). The shim logs every invocation to `.git-shim.log`, answers
`git diff --cached --name-only --diff-filter=ACMR` with `bad.ts`, and answers
`git show :bad.ts` with a `debugger` body. The `gitSource: "shim"` fact records
this. Only git is faked; the guard that parses those answers and blocks the
commit is the real plugin code.

The shim is a POSIX executable script, so this case is meaningful in the
container. A local Windows run cannot execute it.

## Usage

```bash
bun install && bun run build          # the driver probes dist/, it does not build
bun run qa:ecc                       # local run; opencode must be on PATH
bun run qa:ecc -- --docker omo-qa    # same matrix inside a container image
bun run qa:ecc -- --out /tmp/ecc-qa  # override the evidence directory
```

The driver sources `script/agent/qa-sandbox.sh` first, so `XDG_*` and
`CODEX_HOME` point at a throwaway `mktemp` directory and the host
`~/.config/opencode` is never read or written. `run.sh` additionally records
the host `session` count before and after and fails if it changed, which is the
isolation proof.

Exit code is `0` only when every case passes; `1` when a case fails or the host
session count moved; `2` for a setup problem (missing `dist/`, unknown flag).

## Batched runs (`--case`)

A constrained host (Docker Desktop on Windows with an 8 GB VM) kills the
engine partway through a 14-case matrix, and a killed run loses every case
it had already proven. `--case <slug>` runs exactly one case in its own
container, so a crash costs one case and the container teardown returns the
memory before the next one starts:

```bash
SLUGS='skill-ecc guard-destructive guard-commit-quality guard-config-protection \
guard-doc-file-warning profiles-empty profile-unknown disabled-skills user-wins \
route-implement route-verify route-security offgate-would-route route-none'

for slug in $SLUGS; do
  bash script/qa/ecc-qa/run.sh --docker omo-qa-1177:latest \
    --out ".omo/evidence/$STAMP/batch/$slug" --case "$slug"
done

node script/qa/ecc-qa/merge-reports.mjs \
  --in ".omo/evidence/$STAMP/batch" \
  --out ".omo/evidence/$STAMP/final/ecc-qa.json"
```

`merge-reports.mjs` refuses to emit a matrix when a case is missing, keeps
the canonical case order, recomputes `total` / `subRuns` / `passed` /
`failed`, and records `mergedFrom` so the artifact shows which container
produced which case. A merged report is never presented as one uninterrupted
run.

## Output

Everything lands under `.omo/evidence/<YYYYMMDD>-ecc-qa/` (gitignored, never
committed; summarize it in the PR body instead):

- `ecc-qa.json`: the full report with `total`, `subRuns`, per-case facts,
  per-variant facts, checks, and failure diagnostics, bind attempts, and
  pass/fail counts.
- `<subRun>.messages.json`: the session messages and the extracted tool results,
  including the probe facts (`guardTags`, `guardWire`, `toolNames`,
  `agentPromptExposure`, `guideAgentNames`, `gitSource`, `verify`, `planSteps`).
- `<subRun>.plan.json`: the plan a plan-mode sub-run replayed.
- `<subRun>.serve.log`: the opencode server log for that sub-run, with a marker
  line per bind attempt.
- `host-session-isolation.json`: host session count before/after.

The `<subRun>` name is `<slug>` for the default variant and `<slug>--<label>`
for every other variant. The probe's scratch space (the copied plugin,
per-case project directories) goes to the OS temp directory, not the evidence
folder.

## Requirements

- `dist/index.js` and `node_modules/zod` in the tree (`bun install && bun run build`).
- `opencode` on PATH. The matrix names its two hosts explicitly and never blurs
  them: **OpenCode 2.2.5 (target)** is the host a release is judged on, and
  **1.17.7 (control)** is the image the ECC extraction was originally QA'd on
  (`omo-qa-1177`, pinned in `.devcontainer/ecc-qa.Dockerfile`).
- `run.sh` compares the host it is about to drive against the `@opencode-ai/plugin`
  version this package compiles against (root `package.json`, currently 1.18.31)
  and fails closed when the host is older, because such a host wedges while loading
  *any* plugin: on 1.17.7 a four-line plugin that only logs and returns `{}` leaves
  `serve` listening but never answering, at ~900 MB RSS. The floor makes a host
  mismatch a setup failure instead of a product failure. It is not a claim about
  either named host: a host below the floor has to be reconciled with the pin before
  it can be driven at all.
- opencode can install the fake provider's npm runtime into
  `<config home>/opencode/node_modules` on boot (26 packages, ~64 MB, measured in
  a container sandbox). `run.sh` shares one config home
  (`.omo/ecc-config-home`) across cases so that tree is not rebuilt per case;
  sessions stay in the per-run `XDG_DATA_HOME`, so the isolation proof is
  unchanged.
- `node` on the host for the local path; the container path takes its runtime
  from the image. `curl` and `jq` are never needed: the probe uses plain Node.
