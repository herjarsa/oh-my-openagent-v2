import { describe, expect, it } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { ECC_PROFILES, eccSkillsRootPath } from "@oh-my-opencode/skills-loader-core"
import { buildEccSkillUsageGuide, ECC_SKILL_TRIGGERS } from "./ecc-skill-usage-guide"
import type { AvailableSkill } from "./dynamic-agent-prompt-types"

function requireCore(): string[] {
  const core = ECC_PROFILES.core
  if (!Array.isArray(core)) {
    throw new Error("ECC_PROFILES.core must be an array so the catalog test can compare it")
  }
  return [...core]
}

describe("ecc-skill-catalog", () => {
  it("uses exactly the same names in the same order in triggers and core profile", () => {
    // given the curated core list and the trigger table
    const core = requireCore()

    // when the trigger keys are read in insertion order
    const triggerNames = Object.keys(ECC_SKILL_TRIGGERS)

    // then both lists match exactly, so no phantom or missing name can ship
    expect(triggerNames).toEqual(core)
  })

  it("resolves every core name to a real SKILL.md on disk", () => {
    // given the curated core list
    const core = requireCore()

    // when the production root resolver runs in this environment
    const root = eccSkillsRootPath()

    // then the root must exist, otherwise the test cannot prove anything
    if (root === undefined) {
      throw new Error("eccSkillsRootPath() returned undefined: cannot verify ECC skill directories exist")
    }
    const missing = core.filter((name) => !existsSync(join(root, name, "SKILL.md")))
    expect(missing).toEqual([])
  })

  it("keeps at least 30 curated skills", () => {
    // given the curated core list
    const core = requireCore()

    // when the list length is measured
    const count = core.length

    // then truncation of the list is caught
    expect(count).toBeGreaterThanOrEqual(30)
  })

  it("renders every core skill as its own trigger row in the guide", () => {
    // given all core skills reported as available ECC skills
    const core = requireCore()
    const skills: AvailableSkill[] = core.map((name) => ({
      name,
      description: "placeholder description",
      location: "plugin",
      ecc: true,
    }))

    // when the usage guide is built with the whole core list allowed
    const guide = buildEccSkillUsageGuide(skills, core)

    // then each skill renders with its trigger text, proving no key fell through to the fallback
    for (const name of core) {
      expect(guide).toContain("- `" + name + "` - " + ECC_SKILL_TRIGGERS[name])
    }
  })
})
