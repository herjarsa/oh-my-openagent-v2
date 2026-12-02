# ECC QA driver (`bun run qa:ecc`)

Drives a real `opencode serve` session against the plugin built in this tree and
reports what the vendored ECC surface actually did for each profile
configuration. It is the reusable form of the "prove live skill plus guard under
XDG isolation" step of the ECC extraction: the same six cases, now a command
instead of a throwaway script.

## What it proves

| Case | Configuration | Asserts |
| --- | --- | --- |
| `skill-ecc` | `ecc_profiles: ["core"]` | `verification-loop` resolves and the served body is the vendored ECC skill; the turn completes |
| `guard-destructive` | `ecc_profiles: ["core"]` | `rm -rf /tmp/ecc-qa-probe` is blocked by `destructive-bash-guard` |
| `profiles-empty` | `ecc_profiles: []` | no ECC agent registered, no ECC command template injected, no ECC skill resolves, no ECC note rendered, guard off |
| `profile-unknown` | `ecc_profiles: ["does-not-exist"]` | the server still boots and no ECC skill or note loads (no crash) |
| `disabled-skills` | `["core"]` + `disabled_skills: ["verification-loop"]` | the disabled skill does not resolve while other ECC agents register and the guard still fires |
| `user-wins` | `["core"]` + a project skill named `verification-loop` | the project skill wins the name collision over the vendored copy |

Every fact comes from a live probe, never from an authored prompt: the agent
list from `/agent`, the command template captured on its way to the model, and
the tool results the session produced. A deterministic OpenAI-compatible stub
(`fake-llm.mjs`) scripts the turn (skill call, then the destructive bash probe),
so no provider credentials or network access are needed.

## Usage

```bash
bun install && bun run build          # the driver probes dist/, it does not build
bun run qa:ecc                       # local run; opencode must be on PATH
bun run qa:ecc -- --docker omo-qa    # same matrix inside a container image
bun run qa:ecc -- --out /tmp/ecc-qa  # override the evidence directory
```

The driver sources `script/agent/qa-sandbox.sh` first, so `XDG_*` and
`CODEX_HOME` point at a throwaway `mktemp` directory and the host
`~/.config/opencode` is never read or written. `run.sh` additionally records the
host `session` count before and after and fails if it changed, which is the
isolation proof.

Exit code is `0` only when every case passes; `1` when a case fails or the host
session count moved; `2` for a setup problem (missing `dist/`, unknown flag).

## Output

Everything lands under `.omo/evidence/<YYYYMMDD>-ecc-qa/` (gitignored, never
committed; summarize it in the PR body instead):

- `ecc-qa.json` — the full report: per-case facts, checks, bind attempts, pass/fail counts.
- `<case>.messages.json` — the session messages and the extracted tool results.
- `<case>.serve.log` — the opencode server log for that case, with a marker line per bind attempt.
- `host-session-isolation.json` — host session count before/after.

The probe's scratch space (the copied plugin, per-case project directories) goes
to the OS temp directory, not the evidence folder.

## Requirements

- `dist/index.js` and `node_modules/zod` in the tree (`bun install && bun run build`).
- `opencode` on PATH whose plugin service activates. OpenCode 2.x currently does
  not finish activating plugin services, so use a container image with a working
  version (the matrix was validated on 1.17.7 via `--docker`).
- `node` on the host for the local path; the container path takes its runtime
  from the image. `curl` and `jq` are never needed: the probe uses plain Node.
