import { relative } from "node:path"

import type { OmoConfigEnv } from "@oh-my-opencode/omo-config-core"
import { ECC_PROFILES } from "@oh-my-opencode/skills-loader-core/opencode-skill-loader/loader"

import { applyDisabledProviders } from "../shared/disabled-providers"
import { log } from "../shared/logger"
import { loadOmoOpenCodeConfigChain, type OmoOpenCodeConfigView } from "../plugin-config/omo-config-chain"
import { mergeConfigs } from "../plugin-config/config-merger"
import { findUnknownKeyPaths } from "../plugin-config/unknown-key-diagnostics"
import { OhMyOpenCodeConfigSchema, type OhMyOpenCodeConfig } from "./schema"

export type PluginConfigValidation = {
  readonly valid: boolean
  readonly messages: readonly string[]
  readonly path: string | null
  readonly config: OhMyOpenCodeConfig
}

type LoadedConfigView = {
  readonly config: Partial<OhMyOpenCodeConfig>
  readonly messages: readonly string[]
  readonly path: string
}

function shortPath(configPath: string): string {
  const candidate = relative(process.cwd(), configPath)
  return candidate.length > 0 ? candidate : configPath
}

function formatIssuePath(path: readonly PropertyKey[]): string {
  const formatted = path.map((segment) => String(segment)).join(".")
  return formatted.length > 0 ? formatted : "<root>"
}

function schemaMessages(configPath: string, rawConfig: Record<string, unknown>): readonly string[] {
  const result = OhMyOpenCodeConfigSchema.safeParse(rawConfig)
  const validationMessages = result.success
    ? []
    : result.error.issues.map((issue) => `${shortPath(configPath)}: ${formatIssuePath(issue.path)}: ${issue.message}`)
  const unknownKeyMessages = findUnknownKeyPaths(OhMyOpenCodeConfigSchema, rawConfig)
    .map((path) => `${shortPath(configPath)}: Unknown config key: ${formatIssuePath(path)}`)
  return [...validationMessages, ...unknownKeyMessages]
}

function parseConfig(rawConfig: Record<string, unknown>): Partial<OhMyOpenCodeConfig> {
  let config: Partial<OhMyOpenCodeConfig> = {}
  for (const [key, value] of Object.entries(rawConfig)) {
    const result = OhMyOpenCodeConfigSchema.safeParse({ [key]: value })
    if (!result.success) continue
    const section = Object.entries(result.data).find(([parsedKey]) => parsedKey === key)
    if (section !== undefined) config = Object.assign(config, Object.fromEntries([section]))
  }
  return config
}

function parseConfigView(path: string, rawConfig: Record<string, unknown>): LoadedConfigView {
  return {
    config: parseConfig(rawConfig),
    messages: schemaMessages(path, rawConfig),
    path,
  }
}

function mergeViews(views: readonly LoadedConfigView[]): OhMyOpenCodeConfig {
  let config = OhMyOpenCodeConfigSchema.parse({})
  for (const view of views) {
    config = mergeConfigs(config, view.config)
  }
  return config
}

function protectUserFields(
  config: OhMyOpenCodeConfig,
  userConfig: Partial<OhMyOpenCodeConfig>,
): OhMyOpenCodeConfig {
  const userMcpEnvAllowlist = userConfig?.mcp_env_allowlist ?? []
  const userPlaywrightMcpArgs = userConfig?.browser_automation_engine?.playwright_mcp_args
  const browserAutomationEngine = config.browser_automation_engine === undefined
    ? undefined
    : (() => {
      const { playwright_mcp_args: _projectPlaywrightMcpArgs, ...browser } = config.browser_automation_engine
      return browser
    })()

  return {
    ...config,
    mcp_env_allowlist: userMcpEnvAllowlist,
    ...(browserAutomationEngine === undefined
      ? {}
      : {
        browser_automation_engine: userPlaywrightMcpArgs === undefined
          ? browserAutomationEngine
          : { ...browserAutomationEngine, playwright_mcp_args: userPlaywrightMcpArgs },
      }),
  }
}

function materializeAgentModelChains(config: OhMyOpenCodeConfig): OhMyOpenCodeConfig {
  if (config.agents === undefined) return config

  let changed = false
  const agents = Object.fromEntries(Object.entries(config.agents).map(([name, agent]) => {
    if (agent?.models === undefined) return [name, agent]

    const [primary, ...fallbacks] = agent.models
    const {
      models: _models,
      model: _model,
      fallback_models: _fallbackModels,
      reasoning: _reasoning,
      variant: _variant,
      reasoningEffort: _reasoningEffort,
      temperature: _temperature,
      top_p: _topP,
      maxTokens: _maxTokens,
      thinking: _thinking,
      ...rest
    } = agent
    const primarySettings = primary === undefined
      ? {}
      : typeof primary === "string"
        ? { model: primary }
        : primary
    changed = true
    return [name, {
      ...rest,
      ...primarySettings,
      fallback_models: fallbacks,
    }]
  })) as typeof config.agents

  return changed ? { ...config, agents } : config
}

const START_WORK_DEPRECATION_MESSAGE = 'config key "start_work" is deprecated, rename to "ulw_execute" - will be removed next release'

let deprecationWarningSink: (message: string) => void = log

export function _setDeprecationWarningSinkForTesting(sink: (message: string) => void): void {
  deprecationWarningSink = sink
}

export function _resetDeprecationWarningSinkForTesting(): void {
  deprecationWarningSink = log
}

function warnLegacyUlwExecuteKey(views: readonly OmoOpenCodeConfigView[]): void {
  for (const view of views) {
    if (!Object.hasOwn(view.config, "start_work")) continue
    deprecationWarningSink(`[config] ${shortPath(view.path)}: ${START_WORK_DEPRECATION_MESSAGE}`)
  }
}

let eccProfileWarningSink: (message: string) => void = log

export function _setEccProfileWarningSinkForTesting(sink: (message: string) => void): void {
  eccProfileWarningSink = sink
}

export function _resetEccProfileWarningSinkForTesting(): void {
  eccProfileWarningSink = log
}

function warnUnknownEccProfiles(views: readonly OmoOpenCodeConfigView[]): void {
  const knownProfiles = Object.keys(ECC_PROFILES).join(", ")
  for (const view of views) {
    const configured = view.config.ecc_profiles
    if (!Array.isArray(configured)) continue
    const unknown = configured.filter(
      (profile): profile is string =>
        typeof profile === "string" && !Object.hasOwn(ECC_PROFILES, profile),
    )
    if (unknown.length === 0) continue
    const formatted = unknown.map((profile) => JSON.stringify(profile)).join(", ")
    eccProfileWarningSink(
      `[config] ${shortPath(view.path)}: unknown ecc_profiles ignored: ${formatted} - known profiles are: ${knownProfiles}. ECC stays off unless a known profile is configured.`,
    )
  }
}

function migrateLegacyUlwExecuteKey(config: OhMyOpenCodeConfig): OhMyOpenCodeConfig {
  const legacy = config.start_work
  if (legacy === undefined || config.ulw_execute !== undefined) return config

  return { ...config, ulw_execute: legacy }
}

function migrateRalphLoopConfig(config: OhMyOpenCodeConfig): OhMyOpenCodeConfig {
  const legacy = config.ralph_loop
  if (legacy === undefined) return config

  const enabled = typeof legacy.enabled === "boolean" ? legacy.enabled : undefined
  const defaultMaxIterations = typeof legacy.default_max_iterations === "number" ? legacy.default_max_iterations : undefined
  if (enabled === undefined && defaultMaxIterations === undefined) return config

  log("[config] ralph_loop is deprecated and will be removed in a future release. Use goal instead.")
  const existingGoal = config.goal
  return {
    ...config,
    goal: {
      enabled: existingGoal?.enabled ?? enabled ?? false,
      auto_start: existingGoal?.auto_start ?? false,
      default_max_iterations: existingGoal?.default_max_iterations ?? defaultMaxIterations ?? 100,
      resume_on_start: existingGoal?.resume_on_start ?? true,
      resume_window_minutes: existingGoal?.resume_window_minutes ?? 30,
      require_completion_evidence: existingGoal?.require_completion_evidence ?? true,
      inherit_to_children: existingGoal?.inherit_to_children ?? true,
      max_stalls: existingGoal?.max_stalls ?? 3,
    },
  }
}

export function validatePluginConfig(
  directory: string,
  environment: OmoConfigEnv = process.env,
): PluginConfigValidation {
  const chain = loadOmoOpenCodeConfigChain(directory, environment)
  const views = chain.views.map((view) => parseConfigView(view.path, view.config))
  // A deprecated key still loads and still applies, so it is a notice, not a validation failure:
  // counting it here would make `valid` false and report a working config as invalid in doctor.
  const chainMessages = chain.diagnostics
    .filter((diagnostic) => diagnostic.kind !== "deprecated-keys")
    .map((diagnostic) => `${shortPath(diagnostic.path)}: ${diagnostic.message}`)
  const messages = [...chainMessages, ...views.flatMap((view) => view.messages)]
  const firstFailingView = views.find((view) => view.messages.length > 0)
  const firstView = views[0]
  const userConfig = parseConfig(chain.protectedUserView)
  const config = applyDisabledProviders(materializeAgentModelChains(
    protectUserFields(mergeViews(views), userConfig),
  ))
  warnLegacyUlwExecuteKey(chain.views)
  warnUnknownEccProfiles(chain.views)

  return {
    valid: messages.length === 0,
    messages,
    path: chainMessages.length > 0 ? chain.diagnostics[0]?.path ?? null : firstFailingView?.path ?? firstView?.path ?? null,
    config: migrateRalphLoopConfig(migrateLegacyUlwExecuteKey(config)),
  }
}
