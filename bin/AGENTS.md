# bin/ - Published Launcher Shim

## OVERVIEW

Node-side launch surface for every public CLI alias. The root shim runs the fork's own bundled CLI from `dist/`; it is not the TypeScript CLI implementation.

## WHERE TO LOOK

| Task | Location | Notes |
|------|----------|-------|
| Bundled CLI selection | `oh-my-opencode.js` | Bun `dist/cli` first, Node `dist/cli-node` fallback |
| Platform types | `platform.d.ts` | Public declarations for the plain-JS selector |
| Version mismatch output | `version-mismatch.js` | User-facing installed-wrapper/platform-package mismatch diagnostics |
| Behavior tests | `*.test.ts` | Bun tests for invocation routing, CLI selection, and diagnostics |

## RUNTIME FLOW

`oh-my-opencode.js` derives the invocation name, optionally routes the LazyCodex Node installer, then runs the packaged `dist/cli/index.js` with Bun and, when Bun is missing or exits with `SIGILL`, falls back to `dist/cli-node/index.js` with Node. There are no platform packages: `optionalDependencies` carries no `oh-my-opencode-*` entries, so an install can never pull an upstream binary. `OMO_RUNTIME=node` forces the Node bundle. The Node CLI bundle is self-contained (no `node_modules` in reach).

## CONVENTIONS

- Keep this surface Node-compatible; the root shim is a plain Node script.
- Preserve all five aliases. Install-time bundle verification lives in `postinstall.mjs`.
- Keep error output actionable: report the missing bundle paths and the build command, never an upstream package name.
- Tests run from the root with `bun test bin` or as part of `bun test`.

## ANTI-PATTERNS

- Do not import adapter source from `packages/omo-opencode/src/`; this shim must remain usable from the published package layout.
- Do not resolve an external platform package from the installed tree; the fork only runs its own bundles.
- Do not edit generated launcher payloads under `packages/oh-my-opencode-*/bin/`; regenerate them through `script/build-binaries.ts`.
- Do not remove baseline fallback without updating platform tests and publish-platform coverage.
