import { describe, expect, it } from "bun:test"
import { buildEccSkillUsageGuide, hasEccProfiles } from "./ecc-skill-usage-guide"
import type { AvailableSkill } from "./dynamic-agent-prompt-types"

describe("buildEccSkillUsageGuide", () => {
  it("returns empty when no ECC skills", () => {
    const skills: AvailableSkill[] = [
      { name: "foo", description: "d", location: "plugin" },
    ]
    expect(buildEccSkillUsageGuide(skills)).toBe("")
  })

  it("renders guide for available ECC skills", () => {
    const skills: AvailableSkill[] = [
      { name: "verification-loop", description: "d", location: "plugin", ecc: true },
      { name: "tdd-workflow", description: "d", location: "plugin", ecc: true },
    ]
    const out = buildEccSkillUsageGuide(skills)
    expect(out).toContain("ECC Skill Usage")
    expect(out).toContain("verification-loop")
    expect(out).toContain("tdd-workflow")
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
    const allCore = new Set([
      "tdd-workflow",
      "verification-loop",
      "security-review",
      "e2e-testing",
      "eval-harness",
      "deep-research",
      "architecture-decision-records",
      "codebase-onboarding",
      "context-budget",
      "conventional-commit-review",
      "git-workflow",
      "continuous-learning",
      "strategic-compact",
      "iterative-retrieval",
      "production-audit",
      "delivery-gate",
      "agent-self-evaluation",
    ])
    expect(hasEccProfiles(["core"], allCore)).toBe(false)
    expect(hasEccProfiles(["core"], new Set(["verification-loop"]))).toBe(true)
  })
})
