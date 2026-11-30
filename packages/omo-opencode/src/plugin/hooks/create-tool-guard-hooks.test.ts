import { describe, expect, test } from "bun:test"
import type { HookName, OhMyOpenCodeConfig } from "../../config"
import type { ModelCacheState } from "../../plugin-state"
import type { PluginContext } from "../types"
import { buildRulesInjectorOptions, createToolGuardHooks } from "./create-tool-guard-hooks"

const mockContext = {
  directory: "/tmp",
} as PluginContext

const mockModelCacheState = {
  anthropicContext1MEnabled: false,
  modelContextLimitsCache: new Map(),
} satisfies ModelCacheState

describe("buildRulesInjectorOptions", () => {
  test("passes the skip flag through and omits an absent ECC root", () => {
    // given hooks disabled for Claude user rules and no ECC rules vendored
    // when
    const options = buildRulesInjectorOptions({ skipClaudeUserRules: true, eccRulesRoot: null })

    // then only the skip flag is forwarded
    expect(options).toEqual({ skipClaudeUserRules: true })
  })

  test("forwards the vendored ECC rules root when ECC is enabled", () => {
    // given
    // when
    const options = buildRulesInjectorOptions({ skipClaudeUserRules: false, eccRulesRoot: "/repo/ecc-rules" })

    // then
    expect(options).toEqual({ eccRulesRoot: "/repo/ecc-rules" })
  })

  test("omits both flags when neither applies", () => {
    // given
    // when
    const options = buildRulesInjectorOptions({ skipClaudeUserRules: false, eccRulesRoot: null })

    // then
    expect(options).toEqual({})
  })
})

describe("createToolGuardHooks", () => {
  test("builds the hook set without throwing on a minimal config", () => {
    // given
    const pluginConfig = {
      claude_code: {
        hooks: false,
      },
    } as OhMyOpenCodeConfig

    // when then it assembles without throwing and exposes the injector slot
    const hooks = createToolGuardHooks({
      ctx: mockContext,
      pluginConfig,
      modelCacheState: mockModelCacheState,
      isHookEnabled: (hookName: string) => hookName === "rules-injector",
      safeHookEnabled: true,
    })
    expect(hooks).toHaveProperty("rulesInjector")
  })

  test("keeps the ECC guards for a known profile and drops them for a typo", () => {
    // given every ECC guard hook enabled
    const eccGuardHooks = new Set<HookName>([
      "commit-quality-guard",
      "config-protection-guard",
      "doc-file-warning",
      "destructive-bash-guard",
    ])
    const build = (eccProfiles: string[]) => createToolGuardHooks({
      ctx: mockContext,
      pluginConfig: { ecc_profiles: eccProfiles } as OhMyOpenCodeConfig,
      modelCacheState: mockModelCacheState,
      isHookEnabled: (hookName: HookName) => eccGuardHooks.has(hookName),
      safeHookEnabled: true,
    })

    // when a misspelled profile is configured
    const typo = build(["does-not-exist"])

    // then the typo behaves like an empty list and no guard is installed
    expect(typo.commitQualityGuard).toBeNull()
    expect(typo.configProtectionGuard).toBeNull()
    expect(typo.docFileWarning).toBeNull()
    expect(typo.destructiveBashGuard).toBeNull()

    // and a known profile still installs all four guards
    const core = build(["core"])
    expect(core.commitQualityGuard).not.toBeNull()
    expect(core.configProtectionGuard).not.toBeNull()
    expect(core.docFileWarning).not.toBeNull()
    expect(core.destructiveBashGuard).not.toBeNull()
  })
})
