import { describe, expect, it } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { ECC_PROFILES, eccSkillsRootPath } from "@oh-my-opencode/skills-loader-core"
import { ECC_INTENT_PATTERNS } from "../hooks/ecc-intent-router/intent-patterns"
import { buildEccSkillUsageGuide, ECC_SKILL_TRIGGERS } from "./ecc-skill-usage-guide"
import type { AvailableSkill } from "./dynamic-agent-prompt-types"

function requireCore(): string[] {
  const core = ECC_PROFILES.core
  if (!Array.isArray(core)) {
    throw new Error("ECC_PROFILES.core must be an array so the catalog test can compare it")
  }
  return [...core]
}

// The 17 names the 0.5.6 base shipped in ECC_PROFILES.core, frozen verbatim from
// fork/release/0.5.6 (c42eb1ec6e). The 37-name core is additive: these stay in the
// same order at the head of the list, and the 20 names after them are new.
const ECC_CORE_0_5_6: readonly string[] = [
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
]

const ECC_CORE_TOTAL = 37
const ECC_ROUTER_INTENT_TOTAL = 16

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

  it("keeps the 17 base core names unchanged at the head of the list", () => {
    // given the curated core list and the frozen 0.5.6 names
    const core = requireCore()

    // when the head of the list is compared with the base list
    const prefix = core.slice(0, ECC_CORE_0_5_6.length)

    // then the base names are intact and in order, so the 37 are strictly additive
    expect(prefix).toEqual([...ECC_CORE_0_5_6])
    expect(core).toHaveLength(ECC_CORE_TOTAL)
    expect(new Set(core).size).toBe(core.length)
  })

  it("resolves each of the 20 added names to a vendored SKILL.md", () => {
    // given the core names that 0.5.6 did not ship
    const core = requireCore()
    const added = core.slice(ECC_CORE_0_5_6.length)
    const root = eccSkillsRootPath()

    // when each added name is resolved against the ECC content root
    if (root === undefined) {
      throw new Error("eccSkillsRootPath() returned undefined: cannot verify the added names exist")
    }
    const missing = added.filter((name) => !existsSync(join(root, name, "SKILL.md")))

    // then every added name is backed by a real vendored skill, no phantoms
    expect(added).toHaveLength(ECC_CORE_TOTAL - ECC_CORE_0_5_6.length)
    expect(missing).toEqual([])
  })

  it("pins the accepted router-to-core ratio instead of mirroring the catalog", () => {
    // The intent router emits 16 deterministic routes for the whole 37-name core: it is
    // a fast path for unambiguous tasks, not a catalog mirror, so the other 21 names are
    // reached through the skill tool and the usage guide. Asserting one route per core
    // name would force a trigger onto every skill and re-open the bare-noun hijacks M1
    // closed in intent-patterns.ts, so the deviation stays accepted and pinned here.
    //
    // given the router table and the curated core list
    const core = requireCore()

    // then the router stays a narrower surface than the catalog
    expect(ECC_INTENT_PATTERNS).toHaveLength(ECC_ROUTER_INTENT_TOTAL)
    expect(ECC_INTENT_PATTERNS.length).toBeLessThan(core.length)
  })
})
