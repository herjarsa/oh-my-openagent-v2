import { describe, expect, it } from "bun:test"
import { ECC_PROFILES } from "@oh-my-opencode/skills-loader-core"
import { buildEccSkillUsageGuide, ECC_SKILL_TRIGGERS, hasEccProfiles } from "./ecc-skill-usage-guide"
import type { AvailableSkill } from "./dynamic-agent-prompt-types"

function coreNames(): string[] {
  const core = ECC_PROFILES.core
  if (!Array.isArray(core)) throw new Error("ECC_PROFILES.core must be an array")
  return [...core]
}

function eccSkill(name: string): AvailableSkill {
  return { name, description: "d", location: "plugin", ecc: true }
}

describe("buildEccSkillUsageGuide", () => {
  it("returns empty when no ECC skills", () => {
    const skills: AvailableSkill[] = [
      { name: "foo", description: "d", location: "plugin" },
    ]
    expect(buildEccSkillUsageGuide(skills, ["foo"])).toBe("")
  })

  it("renders guide for available ECC skills", () => {
    const skills: AvailableSkill[] = [eccSkill("verification-loop"), eccSkill("tdd-workflow")]
    const out = buildEccSkillUsageGuide(skills, ["verification-loop", "tdd-workflow"])
    expect(out).toContain("ECC Skill Usage")
    expect(out).toContain("verification-loop")
    expect(out).toContain("tdd-workflow")
  })

  it("never emits the full core table when the caller narrows to nothing", () => {
    // given every core skill available but no allowed list
    const skills = coreNames().map(eccSkill)

    // when the guide is built without a narrowing
    const out = buildEccSkillUsageGuide(skills, [])

    // then no row leaks into the prompt
    expect(out).toBe("")
    expect(out).not.toContain("tdd-workflow")
  })

  it("renders only the narrowed rows", () => {
    // given every core skill available
    const skills = coreNames().map(eccSkill)

    // when narrowed to the deliverable gate
    const out = buildEccSkillUsageGuide(skills, ["delivery-gate"])

    // then exactly one row is rendered
    expect(out).toContain("delivery-gate")
    expect(out).not.toContain("tdd-workflow")
  })

  it("derives its rows from the core profile order", () => {
    // given every core skill allowed
    const core = coreNames()
    const out = buildEccSkillUsageGuide(core.map(eccSkill), core)

    // then the rows appear in core order, one per core name
    const positions = core.map((name) => out.indexOf("- `" + name + "` - " + ECC_SKILL_TRIGGERS[name]))
    expect(positions).toEqual([...positions].sort((left, right) => left - right))
    expect(positions.every((position) => position >= 0)).toBe(true)
  })
})

describe("hasEccProfiles", () => {
  it("is false when ECC profiles are explicitly empty", () => {
    expect(hasEccProfiles([])).toBe(false)
  })

  it("is false when no configured profile exists", () => {
    expect(hasEccProfiles(["does-not-exist"])).toBe(false)
    expect(hasEccProfiles(["does-not-exist", ""])).toBe(false)
  })

  it("is true when ECC profiles are configured or defaulted", () => {
    expect(hasEccProfiles(undefined)).toBe(true)
    expect(hasEccProfiles(["core"])).toBe(true)
    expect(hasEccProfiles(["all"])).toBe(true)
    expect(hasEccProfiles(["does-not-exist", "core"])).toBe(true)
  })

  it("is false when every skill in the configured profiles is disabled", () => {
    const allCore = new Set(ECC_PROFILES.core ?? [])

    expect(hasEccProfiles(["core"], allCore)).toBe(false)
    expect(hasEccProfiles(["core"], new Set(["verification-loop"]))).toBe(true)
  })
})
