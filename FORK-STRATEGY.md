# Fork strategy — soft-fork + train propio

Decision: mantener soft-fork con release train propio. No hard-fork por ahora.

Base: upstream `v5.0.0-beta.90` (`05dcba64b`). Pinned a propósito — no perseguir cada beta. Rebase mensual o bajo demanda (ver `V2-PORT.md`).

## Train propio

- Rama: `chore/fork-npm-publish` tracking `fork/chore/fork-npm-publish`.
- Push a `fork` (`herjarsa/oh-my-openagent-v2`), nunca a `origin` salvo contrib puntual.
- Publish en tags `v2-*`, sin merge a `dev`. Workflow: `publish-fork.yml` (necesita `NPM_TOKEN` en CI).
- npm: `@herjarsa/oh-my-openagent-v2`, versionado propio desde `0.1.0`. Reemplaza a upstream, no instalar ambos: mismo plugin id y estado `~/.omo` (ver `FORK-NOTICE.md`).

## Sync selectivo con upstream

- Upstream sigue activo en V2 bridge (`#9389`, `#9391`, SDK `2.0.16`, running `2.0.22`). Se usa como referencia, no como bloqueante.
- Recon matrix fuente de verdad: `V2-HOOK-MAP.md` + `V2-PORT.md`.
- Contribuir de vuelta solo docs/GAPs aislados con test, coste cero si se ignoran. Patrón actual: `V2-9391-GAP-CONTRIB.md` (items 2 y 6 de `#9391`: `command.execute.before` veto vs observe, `autocontinue` necesita diseño).
- Cherry-pick bajo demanda, nunca merge completo de `dev` upstream.

## Sync semanal full-auto (upstream-weekly-sync)

Cadencia: schedule `upstream-weekly-sync` (`512fc979`, semanal sáb 04:17 UTC,
base `scratch/merge-12`, `runInWorktree: true`, `cleanupWorktree: false`).
Piezas versionadas bajo `.github/upstream-sync/`:

- `run-prompt.md` (v1.0.0) — único artefacto versionado del run semanal
  (§§0–6: fetch → diff → integrable → descartada → marker → gates → verify).
- `last-evaluated.json` — marker de idempotencia (`last_evaluated_sha`,
  `origin_dev_sha`, `discarded_shas[]`); se avanza dentro del PR de sync,
  nunca a mano (ver `README.md`).
- `gates-spec.md` (v1.0.0) — spec momus+oracle: ambos `verdict: true`
  (booleano estricto) para proceder; orden fijo
  `gate → merge → bump → tag → push`.
- `create-sync-pr.sh` / `create-sync-pr.ps1` — automatización PR.
- Retención/rollback/caps: `RETENTION.md` (keep last 3 success worktrees,
  never prune failures; patch-forward only; 30 commits / 15 files /
  wall-clock abort).

Failure-mode (vinculante):

- **RED** (cualquier gate `false`, typecheck/build ≠ 0): NO merge, NO tag,
  NO publish. El run se registra como bloqueado y el PR lleva label de
  fallo; el train canónico queda intacto.
- **GREEN** (ambos gates `true` + CI verde): merge (`gh pr merge --merge`,
  solo el PR de sync sobre `scratch/merge-12`) → bump
  (`npm version patch`) → tag (`v2-0.5.6`, solo el tag calculado) →
  push del tag (dispara `publish-fork.yml` → `npm publish --provenance`).

Pin / cherry-pick / watchlist — sin contradicción (aclaración explícita):

- **Pinned base** (`beta.90`): el train NO persigue cada beta upstream.
- **Selective cherry-pick**: el run semanal solo propone cherry-picks
  pequeños, aislados y testeados sobre el train canónico; nunca
  `git merge origin/dev`, nunca rebase del train.
- **Senpi watchlist** (`V2-PORT.md`): `rpc-seam`, atlas retry-runaway,
  senpi runtime bumps, bun 1.4.3 — backport **solo ante síntomas**,
  no proactivamente. Las generaciones grandes (ej. 123-file senpi-task
  rpc core) van a descartada con razón `deferred-generation` salvo plan
  por etapas explícito.

Train canónico + monotonicidad:

- Canónico: `scratch/merge-12 @ 0.5.5` (`b41c08e`, tag `v2-0.5.5`).
  `chore/fork-npm-publish @ 0.4.2` está stale (13 commits detrás del
  registry) — no publicar desde él.
- Regla: `next = max(published, local) + patch`; ABORT publish si
  `proposed <= published` (floor registry `latest`, hoy `0.5.5` →
  next `0.5.6` / `v2-0.5.6`). Tags locales no publicados
  (`v2-0.2.5`, `v2-0.2.6`, `v2-0.5.0..v2-0.5.4`) NUNCA se pushean.

## Lo que se queda en el fork

Fixes empíricos del host V2 (no esperar a que upstream los acepte):

- `829854b63`: prompt text como flat string (host 2.0.19 rechaza objeto).
- `42421e0e0`: tolerar ausencia de `app.agents` en cliente V2.
- `95a8389` / `d0c1458`: nombres agent display-name vs config-key (`Sisyphus-Junior` -> `sisyphus-junior`) + retry.
- `delegate-task`: supervisión child, resume por keyword/stall, fail-fast sin progreso.
- `background-agent`: reintento y routing a V2 host.

## Remanentes upstream intencionales

`package.json` aún apunta a upstream (`repository`, `bugs`, `author`, `omowright: github:code-yeongyu/...`). Intencional en soft-fork. Cambiar solo en hard-fork.

## Reglas operativas

- Cachés locales nunca se commitean: `.codegraph/`, `graphify-out/`, `NUL` (ver `.gitignore`).
- Evidencia QA local bajo `.omo/evidence/`, resumida en el PR, nunca commiteada (`#8703`).
- Cada cambio V2: actualizar `V2-HOOK-MAP.md` si toca mapeo, y `V2-PORT.md` si cambia fase/scope.

## Cuándo hacer hard-fork

Solo si: upstream archiva opencode, cambia licencia de forma que bloquee, o el sync cuesta más que mantener solo. Entonces: cambiar `repository/bugs/homepage/author`, decidir licencia, renombrar bins, quitar deps `github:code-yeongyu/*`, y documentarlo aquí.
