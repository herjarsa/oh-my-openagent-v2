import { describe, expect, test } from "bun:test"
import type { AvailableSkill } from "../../agents/dynamic-agent-prompt-builder"
import type { OhMyOpenCodeConfig } from "../../config"
import type { PluginContext } from "../types"
import { createTransformHooks } from "./create-transform-hooks"

function createHooks(availableSkills: AvailableSkill[]) {
  return createTransformHooks({
    ctx: { client: {} } as unknown as PluginContext,
    pluginConfig: {} as OhMyOpenCodeConfig,
    isHookEnabled: () => false,
    availableSkills,
  })
}

describe("createTransformHooks ecc router gate", () => {
  test("#given an empty availableSkills list (ecc_profiles: []) #when the hooks are built #then no ecc router is composed", () => {
    expect(createHooks([]).eccIntentRouter).toBeNull()
  })

  test("#given only skills without the ecc origin #when the hooks are built #then no ecc router is composed", () => {
    const skills: AvailableSkill[] = [
      { name: "verification-loop", description: "builtin skill", location: "plugin" },
    ]

    expect(createHooks(skills).eccIntentRouter).toBeNull()
  })

  test("#given one vendored ecc skill #when the hooks are built #then the ecc router is composed", () => {
    const skills: AvailableSkill[] = [
      { name: "tdd-workflow", description: "vendored ecc skill", location: "plugin", ecc: true },
    ]

    expect(createHooks(skills).eccIntentRouter).not.toBeNull()
  })
})
