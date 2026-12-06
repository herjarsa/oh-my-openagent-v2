# Third Party Notices

This file enumerates third-party components redistributed by the root `oh-my-opencode` package surface from `package.json` `files[]`, root production dependencies, and bundled MCP/runtime payloads.

Generator/checker note: update this file with the audited component list, then run `node scripts/check-third-party-notices.mjs`. Task 11 owns tarball ship verification.

## Downloaded binaries

### comment-checker v0.8.0
- License: MIT, as declared by the upstream project.
- Copyright: Yeongyu Kim and contributors.
- Upstream URL: https://github.com/code-yeongyu/go-claude-code-comment-checker/releases

## Components

### @clack/prompts@1.5.0
- License: MIT, from `node_modules/@clack/prompts/LICENSE`.
- Copyright: Copyright (c) Nate Moore.
- Upstream URL: https://github.com/bombshell-dev/clack
- Where-bundled: root production dependency.

### @modelcontextprotocol/sdk@1.29.0
- License: MIT, from `node_modules/@modelcontextprotocol/sdk/LICENSE`.
- Copyright: Copyright (c) 2024 Anthropic, PBC.
- Upstream URL: https://github.com/modelcontextprotocol/typescript-sdk
- Where-bundled: root production dependency for MCP client/server integration.

### @opencode-ai/plugin@1.15.13
- License: MIT, from package metadata. The inspected package did not include a separate LICENSE file.
- Copyright: OpenCode contributors.
- Upstream URL: https://www.npmjs.com/package/@opencode-ai/plugin
- Where-bundled: root production dependency for the OpenCode plugin API.

### @opencode-ai/sdk@1.15.13
- License: MIT, from package metadata. The inspected package did not include a separate LICENSE file.
- Copyright: OpenCode contributors.
- Upstream URL: https://www.npmjs.com/package/@opencode-ai/sdk
- Where-bundled: root production dependency for OpenCode API access.

### @opentui/core@0.5.8
- License: MIT, from `node_modules/@opentui/core/LICENSE`.
- Copyright: Copyright (c) 2025 opentui.
- Upstream URL: https://www.npmjs.com/package/@opentui/core
- Where-bundled: root production dependency.

### @opentui/keymap@0.5.8
- License: MIT, from `node_modules/@opentui/keymap/LICENSE`.
- Copyright: Copyright (c) 2025 opentui.
- Upstream URL: https://www.npmjs.com/package/@opentui/keymap
- Where-bundled: root production dependency.

### @opentui/solid@0.5.8
- License: MIT, from `node_modules/@opentui/solid/LICENSE`.
- Copyright: Copyright (c) 2025 opentui.
- Upstream URL: https://www.npmjs.com/package/@opentui/solid
- Where-bundled: root production dependency.

### commander@14.0.3
- License: MIT, from `node_modules/commander/LICENSE`.
- Copyright: Copyright (c) 2011 TJ Holowaychuk.
- Upstream URL: https://github.com/tj/commander.js
- Where-bundled: root production dependency.

### detect-libc@2.1.2
- License: Apache-2.0, from `node_modules/detect-libc/LICENSE`.
- Copyright: detect-libc contributors.
- Upstream URL: https://github.com/lovell/detect-libc
- Where-bundled: root production dependency used by platform/runtime detection.

### diff@9.0.0
- License: BSD-3-Clause, from `node_modules/diff/LICENSE`.
- Copyright: Copyright (c) 2009-2015, Kevin Decker.
- Upstream URL: https://github.com/kpdecker/jsdiff
- Where-bundled: root production dependency used by diff rendering and patch helpers.

### js-yaml@4.2.0
- License: MIT, from `node_modules/js-yaml/LICENSE`.
- Copyright: Copyright (C) 2011-2015 Vitaly Puzrin.
- Upstream URL: https://github.com/nodeca/js-yaml
- Where-bundled: root production dependency used by frontmatter and YAML parsing.

### jsonc-parser@3.3.1
- License: MIT, from `node_modules/jsonc-parser/LICENSE.md`.
- Copyright: Copyright (c) Microsoft.
- Upstream URL: https://github.com/microsoft/node-jsonc-parser
- Where-bundled: root production dependency.

### pi-comment-checker
- Copyright: Yeongyu Kim.
- Upstream URL: https://github.com/code-yeongyu

### pi-lsp-client
- Copyright: Yeongyu Kim.
- Upstream URL: https://github.com/code-yeongyu
- Where-bundled: adapted LSP runtime in `packages/lsp-tools-mcp`, `packages/lsp-core`, and the Codex plugin LSP component shipped by the root package file surface.

### pi-rules
- Copyright: Yeongyu Kim.
- Upstream URL: https://github.com/code-yeongyu

### picocolors@1.1.1
- License: ISC, from `node_modules/picocolors/LICENSE`.
- Copyright: Copyright (c) 2021-2024 Oleksii Raspopov, Kostiantyn Denysov, Anton Verinov.
- Upstream URL: https://github.com/alexeyraspopov/picocolors
- Where-bundled: root production dependency for terminal color formatting.

### picomatch@4.0.4
- License: MIT, from `node_modules/picomatch/LICENSE`.
- Copyright: Copyright (c) 2017-present, Jon Schlinkert.
- Upstream URL: https://github.com/micromatch/picomatch
- Where-bundled: root production dependency.

### posthog-node@5.35.12
- License: Apache-2.0 text in `node_modules/posthog-node/LICENSE`; package metadata declares MIT.
- Copyright: Copyright 2020 Posthog / Hiberly, Inc.; Copyright 2015 Mixpanel, Inc.
- Upstream URL: https://github.com/PostHog/posthog-js
- Where-bundled: root production dependency for anonymous telemetry.

### vscode-jsonrpc@8.2.1
- License: MIT, from `node_modules/vscode-jsonrpc/License.txt`.
- Copyright: Copyright (c) Microsoft Corporation.
- Upstream URL: https://github.com/microsoft/vscode-languageserver-node
- Where-bundled: root production dependency for LSP JSON-RPC transport.

### zod@4.4.3
- License: MIT, from `node_modules/zod/LICENSE`.
- Copyright: Copyright (c) 2025 Colin McDonnell.
- Upstream URL: https://zod.dev
- Where-bundled: root production dependency.

### ECC (Everything Claude Code) content pack
- Upstream URL: https://github.com/affaan-m/ECC
- Pack license: MIT, from the upstream `LICENSE` (Copyright (c) 2026 Affaan Mustafa). This is the license of the pack as a whole, and of every skill that does not declare its own.
- Copyright: affaan-m and contributors.
- Our license: this package ships under `SUL-1.0`, which does not relicense any vendored ECC content. The pack keeps its own terms.
- Where-bundled: vendored build-time content under `packages/shared-skills/ecc-skills` (311 skills, 613 files), `packages/shared-skills/ecc-agents` (70 agents), `packages/shared-skills/ecc-commands` (35 commands), and `packages/shared-skills/ecc-rules` (15 rule files); behavior ports (commit-quality, config-protection, doc-warning, destructive-bash) reimplement the upstream hook specs natively.

#### ECC license inventory (311 skills)

19 of the 311 `SKILL.md` files declare a `license:` frontmatter field. The other 292 declare none and take the upstream MIT above.

| License | Count | Skills |
| --- | --- | --- |
| MIT (declared) | 10 | `agent-eval`, `benchmark`, `benchmark-methodology`, `benchmark-optimization-loop`, `data-throughput-accelerator`, `latency-critical-systems`, `mle-workflow`, `parallel-execution-optimizer`, `recursive-decision-ledger`, `verification-loop` |
| Apache-2.0 | 8 | `carrier-relationship-management`, `customs-trade-compliance`, `energy-procurement`, `inventory-demand-planning`, `logistics-exception-management`, `production-scheduling`, `quality-nonconformance`, `returns-reverse-logistics` |
| CC-BY-SA-4.0 | 1 | `osint-investigation` |
| MIT (inherited from the pack) | 292 | every other skill |

Every declared sub-license, by path. Each entry is the `license:` field of that skill's `SKILL.md`:

- `packages/shared-skills/ecc-skills/carrier-relationship-management/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/customs-trade-compliance/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/energy-procurement/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/inventory-demand-planning/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/logistics-exception-management/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/production-scheduling/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/quality-nonconformance/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/returns-reverse-logistics/SKILL.md`: Apache-2.0
- `packages/shared-skills/ecc-skills/osint-investigation/SKILL.md`: CC-BY-SA-4.0
- `packages/shared-skills/ecc-skills/osint-investigation/LICENSE.txt`: CC-BY-SA-4.0 (the full license text)
- `packages/shared-skills/ecc-skills/agent-eval/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/benchmark/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/benchmark-methodology/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/benchmark-optimization-loop/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/data-throughput-accelerator/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/latency-critical-systems/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/mle-workflow/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/parallel-execution-optimizer/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/recursive-decision-ledger/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/verification-loop/SKILL.md`: MIT
- `packages/shared-skills/ecc-skills/taste-application/scripts/LICENSE`: MIT (Copyright (c) 2026 Affaan Mustafa), covering that script directory.

- The eight Apache-2.0 skills declare the SPDX id in `SKILL.md` frontmatter only. No `LICENSE` or `NOTICE` file is vendored in their directories, so the Apache-2.0 text itself is not reproduced in this repository.
- `osint-investigation` is the only skill shipping its own license text, at `packages/shared-skills/ecc-skills/osint-investigation/LICENSE.txt` (Creative Commons Attribution-ShareAlike 4.0 International). The share-alike term attaches to that skill's content, not to the rest of the pack.
- `packages/shared-skills/ecc-skills/taste-application/scripts/LICENSE` is an MIT license (Copyright (c) 2026 Affaan Mustafa) covering that script directory.
- `scripts/check-third-party-notices.mjs` requires one heading per root production dependency and one per bundled runtime component. It does not read this inventory, so keep the table in sync by hand whenever the vendored pack is refreshed.
