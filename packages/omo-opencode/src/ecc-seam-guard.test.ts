/**
 * ECC seam guards.
 *
 * The 0.5.9 line carries the whole ECC pack through a deliberately narrow seam. A
 * merge that widens that seam still compiles, still typechecks and still passes the
 * ECC QA matrix, so the width itself is what has to be pinned:
 *
 * 1. `ecc_profiles` and `disabled_skills` are read in a fixed set of files.
 * 2. The four ECC tool guards are registered in exactly one composer, each behind
 *    the same `hasEccProfiles` gate, and `HookNameSchema` names exactly those four.
 * 3. `HookNameSchema` keeps its upstream shape: no upstream name disappears, and
 *    the ECC guards are the only additions.
 * 4. `eccEnabled` stays on the agent assembly side and never reaches the hook or
 *    tool wiring, which gates on `ecc_profiles` instead.
 *
 * Every assertion below is a file-set equality against a literal list. That is
 * intentional: a new reader has to be added here, in the same change, so the next
 * upstream merge cannot silently inherit a wider surface than the one this fork
 * reviewed.
 *
 * The scan reads the tree directly rather than shelling out to `git grep`, so the
 * audit also covers untracked files and works the same in CI.
 */
import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

function repoRootFrom(start: string): string {
  let dir = start
  for (;;) {
    if (existsSync(path.join(dir, "bun.lock")) || existsSync(path.join(dir, ".git"))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) throw new Error("repo root sentinel not found")
    dir = parent
  }
}

const WORKSPACE_ROOT = repoRootFrom(import.meta.dir)
const PACKAGE_SRC = path.join(WORKSPACE_ROOT, "packages", "omo-opencode", "src")
const AUDIT_FILE = "ecc-seam-guard.test.ts"

const TOOL_GUARD_COMPOSER = "plugin/hooks/create-tool-guard-hooks.ts"
const HOOK_SCHEMA = "config/schema/hooks.ts"
const AGENT_FACTORY_TYPES = "agents/types.ts"
const HOOKS_BARREL = "hooks/index.ts"

const ECC_TOOL_GUARDS = [
  "commit-quality-guard",
  "config-protection-guard",
  "destructive-bash-guard",
  "doc-file-warning",
] as const

const ECC_GUARD_FACTORIES = [
  "createCommitQualityGuardHook",
  "createConfigProtectionGuardHook",
  "createDestructiveBashGuardHook",
  "createDocFileWarningHook",
] as const

/**
 * Hook names that come from upstream. `HookNameSchema` may only add to this list,
 * never drop from it, and the only allowed additions are `ECC_TOOL_GUARDS`.
 *
 * `momus-review-persistence` is absent because this line forked upstream before it
 * existed; that is a property of the fork point, not a removal, so it is not listed.
 */
const UPSTREAM_HOOK_NAMES = [
  "todo-continuation-enforcer",
  "session-notification",
  "comment-checker",
  "tool-output-truncator",
  "question-label-truncator",
  "directory-agents-injector",
  "directory-readme-injector",
  "empty-task-response-detector",
  "think-mode",
  "model-fallback",
  "anthropic-context-window-limit-recovery",
  "preemptive-compaction",
  "rules-injector",
  "background-notification",
  "auto-update-checker",
  "ast-grep-sg-provision",
  "startup-toast",
  "keyword-detector",
  "agent-usage-reminder",
  "non-interactive-env",
  "interactive-bash-session",
  "tool-pair-validator",
  "monitor-status-injector",
  "goal",
  "category-skill-reminder",
  "compaction-context-injector",
  "compaction-todo-preserver",
  "claude-code-hooks",
  "auto-slash-command",
  "edit-error-recovery",
  "json-error-recovery",
  "delegate-task-retry",
  "prometheus-md-only",
  "sisyphus-junior-notepad",
  "team-tool-gating",
  "no-sisyphus-gpt",
  "no-hephaestus-non-gpt",
  "hephaestus-agents-md-injector",
  "ulw-execute",
  "atlas",
  "unstable-agent-babysitter",
  "task-resume-info",
  "stop-continuation-guard",
  "tasks-todowrite-disabler",
  "runtime-fallback",
  "write-existing-file-guard",
  "notepad-write-guard",
  "bash-file-read-guard",
  "hashline-read-enhancer",
  "read-image-resizer",
  "todo-description-override",
  "webfetch-redirect-guard",
  "fsync-skip-warning",
  "plan-format-validator",
  "legacy-plugin-toast",
  "native-edition-nudge",
] as const

/** Every file allowed to read `ecc_profiles`. */
const ECC_PROFILES_READERS = [
  "config/schema/oh-my-opencode-config.ts",
  "config/validate.test.ts",
  "config/validate.ts",
  "hooks/anthropic-context-window-limit-recovery/recovery-hook.test-support.ts",
  "plugin-handlers/agent-config-handler.ts",
  "plugin-handlers/agent-source-loader-ecc.test.ts",
  "plugin-handlers/agent-source-loader.ts",
  "plugin-v2/setup.ts",
  "plugin/hooks/create-skill-hooks.ts",
  "plugin/hooks/create-tool-guard-hooks.test.ts",
  "plugin/hooks/create-tool-guard-hooks.ts",
  "plugin/hooks/create-transform-hooks.test.ts",
  "plugin/skill-context.ts",
  "plugin/tool-registry-core-tools.ts",
  "tools/slashcommand/command-discovery-ecc.test.ts",
] as const

/** Every file allowed to read `disabled_skills`. */
const DISABLED_SKILLS_READERS = [
  "config/AGENTS.md",
  "config/schema/agent-names.test.ts",
  "config/schema/oh-my-opencode-config.ts",
  "features/opencode-runtime-skills/runtime-skill-config.test.ts",
  "plugin-config/config-merger.ts",
  "plugin-handlers/command-config-handler.test.ts",
  "plugin-handlers/config-handler.test.ts",
  "plugin-v2/setup.ts",
  "plugin/skill-context-shared-skill.test.ts",
  "testing/create-plugin-module.test.ts",
  "testing/create-plugin-module.ts",
] as const

/** Every file allowed to mention `eccEnabled`. */
const ECC_ENABLED_FILES = [
  "agents/agent-builder.ts",
  "agents/builtin-agents.ts",
  "agents/builtin-agents/general-agents.ts",
  "agents/ecc-note-gating.test.ts",
  "agents/momus.ts",
  "agents/oracle.ts",
  "agents/prometheus/system-prompt.ts",
  "agents/sisyphus-junior/agent.ts",
  "agents/types.ts",
  "plugin-handlers/agent-config-assembly.ts",
  "plugin-handlers/agent-config-handler.ts",
  "plugin-handlers/prometheus-agent-config-builder.ts",
  "plugin-v2/setup.ts",
] as const

/** Relative posix path -> file contents, for every file under the package src. */
function buildSourceIndex(): Map<string, string> {
  const index = new Map<string, string>()
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (!entry.isFile()) continue
      const relativePath = path.relative(PACKAGE_SRC, full).split(path.sep).join("/")
      if (relativePath === AUDIT_FILE) continue
      if (statSync(full).size > 2_000_000) continue
      index.set(relativePath, readFileSync(full, "utf8"))
    }
  }
  walk(PACKAGE_SRC)
  return index
}

/**
 * Built once at import time. Reading ~2.8k files costs seconds on a cold Windows
 * cache, and paying that inside a test would spend the test's timeout budget on IO
 * instead of on the assertion it guards.
 */
const SOURCE_INDEX = buildSourceIndex()

function filesMentioning(needle: string): string[] {
  const hits: string[] = []
  for (const [relativePath, contents] of SOURCE_INDEX) {
    if (contents.includes(needle)) hits.push(relativePath)
  }
  return hits.sort()
}

function occurrences(relativePath: string, needle: string): number {
  const contents = SOURCE_INDEX.get(relativePath)
  if (contents === undefined) throw new Error(`${relativePath} is not in the source index`)
  return contents.split(needle).length - 1
}

function hookNamesInSchema(): string[] {
  const contents = SOURCE_INDEX.get(HOOK_SCHEMA)
  if (contents === undefined) throw new Error(`${HOOK_SCHEMA} is not in the source index`)
  const names: string[] = []
  for (const match of contents.matchAll(/^\s+"([a-z0-9-]+)",$/gm)) names.push(match[1])
  return names.sort()
}

function eccGuardedRegistrationSites(): { hookName: string; file: string }[] {
  const sites: { hookName: string; file: string }[] = []
  for (const [relativePath, contents] of SOURCE_INDEX) {
    for (const match of contents.matchAll(/isHookEnabled\("([a-z0-9-]+)"\)\s*&&\s*hasEccProfiles/g)) {
      sites.push({ hookName: match[1], file: relativePath })
    }
  }
  return sites.sort((left, right) => left.hookName.localeCompare(right.hookName))
}

function hookDirectoryFor(factory: string): string {
  return factory
    .replace(/^create/, "")
    .replace(/Hook$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
}

describe("ECC profile seam", () => {
  test("#given the package source #when scanned for ecc_profiles #then only the pinned readers carry it", () => {
    // given
    const pinned = [...ECC_PROFILES_READERS].sort()

    // when
    const readers = filesMentioning("ecc_profiles")

    // then
    expect(readers).toEqual(pinned)
  })

  test("#given the package source #when scanned for disabled_skills #then only the pinned readers carry it", () => {
    // given
    const pinned = [...DISABLED_SKILLS_READERS].sort()

    // when
    const readers = filesMentioning("disabled_skills")

    // then
    expect(readers).toEqual(pinned)
  })
})

describe("ECC tool guard registration", () => {
  test("#given the package source #when scanned for the ECC gate #then every guarded registration is in the one composer", () => {
    // given
    const expected = ECC_TOOL_GUARDS.map((hookName) => ({ hookName, file: TOOL_GUARD_COMPOSER }))

    // when
    const sites = eccGuardedRegistrationSites()

    // then
    expect(sites).toEqual(expected)
  })

  test("#given the package source #when scanned for the hasEccProfiles gate #then it appears only in the tool guard composer", () => {
    // given
    const pinned = [TOOL_GUARD_COMPOSER]

    // when
    const files = filesMentioning("&& hasEccProfiles")

    // then
    expect(files).toEqual(pinned)
  })

  test("#given the four ECC guard factories #when traced to their importers #then exactly one composer wires them", () => {
    // given
    const expected = ECC_GUARD_FACTORIES.map((factory) => ({
      factory,
      importers: [TOOL_GUARD_COMPOSER],
    }))

    // when
    const composers = ECC_GUARD_FACTORIES.map((factory) => {
      const ownDirectory = `hooks/${hookDirectoryFor(factory)}/`
      const importers = filesMentioning(factory).filter(
        (file) => file !== HOOKS_BARREL && !file.startsWith(ownDirectory),
      )
      return { factory, importers }
    })

    // then
    expect(composers).toEqual(expected)
  })

  test("#given HookNameSchema #when compared with the guarded registrations #then the ECC guard names match exactly", () => {
    // given
    const guardNames = new Set<string>(ECC_TOOL_GUARDS)
    const schemaGuards = hookNamesInSchema().filter((name) => guardNames.has(name))

    // when
    const registered = eccGuardedRegistrationSites().map((site) => site.hookName)

    // then
    expect(schemaGuards).toEqual([...ECC_TOOL_GUARDS])
    expect(registered).toEqual([...ECC_TOOL_GUARDS])
  })
})

describe("HookNameSchema upstream shape", () => {
  test("#given HookNameSchema #when compared with the upstream names #then no upstream hook name is missing", () => {
    // given
    const schemaNames = hookNamesInSchema()

    // when
    const missing = UPSTREAM_HOOK_NAMES.filter((name) => !schemaNames.includes(name))

    // then
    expect(missing).toEqual([])
  })

  test("#given HookNameSchema #when the non-upstream names are collected #then they are exactly the ECC guards", () => {
    // given
    const upstream = new Set<string>(UPSTREAM_HOOK_NAMES)

    // when
    const additions = hookNamesInSchema().filter((name) => !upstream.has(name))

    // then
    expect(additions).toEqual([...ECC_TOOL_GUARDS])
  })
})

describe("ECC agent flag seam", () => {
  test("#given the package source #when scanned for eccEnabled #then only the pinned assembly-side files carry it", () => {
    // given
    const pinned = [...ECC_ENABLED_FILES].sort()

    // when
    const carriers = filesMentioning("eccEnabled")

    // then
    expect(carriers).toEqual(pinned)
  })

  test("#given the hook and tool wiring #when scanned for eccEnabled #then the agent flag never reaches it", () => {
    // given
    const carriers = filesMentioning("eccEnabled")

    // when
    const offenders = carriers.filter(
      (file) => file.startsWith("plugin/hooks/") || file.startsWith("tools/"),
    )

    // then
    expect(offenders).toEqual([])
  })

  test("#given the agent factory types #when counted #then eccEnabled appears in exactly one factory signature", () => {
    // given
    const expected = 1

    // when
    const count = occurrences(AGENT_FACTORY_TYPES, "eccEnabled")

    // then
    expect(count).toBe(expected)
  })
})
