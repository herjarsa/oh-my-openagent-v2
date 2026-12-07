// The vendored ECC agent pack, resolved for a v2 host.
//
// On the V1 path `loadAgentSources` (inside the `config` hook) is the only thing
// that reads `eccAgentsRootPath()` and turns those markdown definitions into
// agents. The v2 adapter never runs that hook, so 2.x served the core agents and
// none of the ECC ones — `eccAgents: 0` against the 1.17.7 control's 70.
//
// This module does the resolution once, in one place, so the v2 setup only has to
// apply what it returns and a test can pin the selection without a host.

import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { loadAgentDefinitions } from "../features/claude-code-agent-loader"
import type { V2AgentFullDraft } from "./translate-agent"
import { translateAgentConfigToV2Draft } from "./translate-agent"

export type EccAgentDraft = {
  /** Agent id, which is also the definition file's basename. */
  id: string
  draft: V2AgentFullDraft & { id: string }
}

export type CollectEccAgentDraftsInput = {
  /** Root of the vendored pack; undefined when ECC is off or the pack is absent. */
  directory: string | undefined
  /** Agents the user disabled; never registered. */
  disabledAgents: readonly string[]
  anthropicProvider?: string
}

export type CollectEccAgentDraftsResult = {
  /** How many definition files the pack holds, whether or not they became drafts. */
  discovered: number
  drafts: EccAgentDraft[]
  /** Names that were present but not registered, with the caller's own logging deciding why. */
  skipped: string[]
}

const EMPTY: CollectEccAgentDraftsResult = { discovered: 0, drafts: [], skipped: [] }

/**
 * Reads the ECC pack and translates every definition into a v2 agent draft.
 * Returns empty (never throws) for a missing or empty pack.
 */
export function collectEccAgentDrafts(input: CollectEccAgentDraftsInput): CollectEccAgentDraftsResult {
  if (input.directory === undefined || !existsSync(input.directory)) return EMPTY

  const directory = input.directory
  const definitionPaths = readdirSync(directory)
    .filter((file) => file.toLowerCase().endsWith(".md"))
    .map((file) => join(directory, file))
  if (definitionPaths.length === 0) return EMPTY

  const definitions = loadAgentDefinitions(definitionPaths, "opencode", input.anthropicProvider)
  const disabled = new Set(input.disabledAgents)
  const drafts: EccAgentDraft[] = []
  const skipped: string[] = []

  for (const [name, config] of Object.entries(definitions)) {
    if (config == null || disabled.has(name)) {
      skipped.push(name)
      continue
    }
    const draft = translateAgentConfigToV2Draft(name, config as never)
    if (draft === null) {
      skipped.push(name)
      continue
    }
    drafts.push({ id: name, draft })
  }

  return { discovered: definitionPaths.length, drafts, skipped }
}
