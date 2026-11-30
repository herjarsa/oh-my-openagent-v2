import { describe, expect, it } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { OhMyOpenCodeConfig } from "../config"
import { loadAgentSources } from "./agent-source-loader"
import type { PluginComponents } from "./plugin-components-loader"

function createPluginComponents(): PluginComponents {
  return {
    commands: {},
    skills: {},
    agents: {},
    mcpServers: {},
    hooksConfigs: [],
    plugins: [],
    errors: [],
  }
}

function createPluginConfig(eccProfiles?: readonly string[]): OhMyOpenCodeConfig {
  return { ecc_profiles: eccProfiles } as unknown as OhMyOpenCodeConfig
}

function loadSources(pluginConfig: OhMyOpenCodeConfig) {
  const directory = mkdtempSync(join(tmpdir(), "omo-ecc-agent-gate-"))
  try {
    return loadAgentSources({
      config: {},
      pluginConfig,
      ctx: { directory },
      pluginComponents: createPluginComponents(),
    })
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

describe("ECC agent gating by ecc_profiles", () => {
  it("#given no ecc_profiles #when loading agent sources #then vendored ECC agents load", () => {
    // given no ECC configuration at all
    // when
    const sources = loadSources(createPluginConfig(undefined))

    // then the core default keeps the vendored agent set
    expect(Object.keys(sources.agentDefinitionAgents)).toContain("architect")
    expect(
      sources.customAgentSummaries.some((summary) => summary.name === "architect"),
    ).toBe(true)
  }, { timeout: 30_000 })

  it("#given a named ecc profile #when loading agent sources #then ECC agents stay available", () => {
    // given the default profile spelled out
    // when
    const sources = loadSources(createPluginConfig(["core"]))

    // then
    expect(Object.keys(sources.agentDefinitionAgents)).toContain("architect")
  }, { timeout: 30_000 })

  it("#given an explicit empty ecc_profiles #when loading agent sources #then no ECC agent loads", () => {
    // given ECC explicitly disabled
    // when
    const sources = loadSources(createPluginConfig([]))

    // then not a single vendored ECC agent survives
    expect(Object.keys(sources.agentDefinitionAgents)).toEqual([])
    expect(
      sources.customAgentSummaries.some((summary) => summary.name === "architect"),
    ).toBe(false)
  }, { timeout: 30_000 })

  it("#given an unknown ecc profile #when loading agent sources #then no ECC agent loads", () => {
    // given a misspelled profile name
    // when
    const sources = loadSources(createPluginConfig(["does-not-exist"]))

    // then the typo behaves like an empty list and loads none of the vendored agents
    expect(Object.keys(sources.agentDefinitionAgents)).toEqual([])
    expect(
      sources.customAgentSummaries.some((summary) => summary.name === "architect"),
    ).toBe(false)
  }, { timeout: 30_000 })
})
