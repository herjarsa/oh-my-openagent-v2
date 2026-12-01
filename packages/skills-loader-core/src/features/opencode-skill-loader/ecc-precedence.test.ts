import { describe, expect, it } from "bun:test"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { CommandDefinition } from "@oh-my-opencode/claude-code-compat-core/claude-code-command-loader/types"
import type { BuiltinSkill } from "../builtin-skills/types"
import { extractSkillTemplate } from "./loaded-skill-template-extractor"
import { mergeSkills } from "./merger"
import { skillPriority } from "./merger/scope-priority"
import { deduplicateSkillsByName } from "./skill-deduplication"
import type { LoadedSkill, SkillScope } from "./types"

function createLoadedSkill(
  scope: SkillScope,
  name: string,
  description: string,
  eccOrigin?: true,
): LoadedSkill {
  const definition: CommandDefinition = {
    name,
    description,
    template: "template",
  }

  return { name, definition, scope, ...(eccOrigin ? { eccOrigin } : {}) }
}

function createBuiltin(name: string, description: string): BuiltinSkill {
  return { name, description, template: "builtin-template" }
}

function mergeThroughSkillContextPath(builtin: BuiltinSkill, ecc: LoadedSkill): LoadedSkill[] {
  // createSkillContext hands the vendored ECC skills in this group position, so
  // this is the merge path the plugin actually takes.
  return mergeSkills([builtin], undefined, [], [ecc], [], [], [])
}

describe("ECC origin precedence", () => {
  describe("deduplicateSkillsByName (discoverSkills path)", () => {
    it("lets the vendored ECC skill win a name tie against a builtin", () => {
      // given a builtin that claimed the name first and an ECC skill with it
      const builtin = createLoadedSkill("builtin", "security-review", "builtin body")
      const ecc = createLoadedSkill("shared", "security-review", "ecc body", true)

      // when
      const winners = deduplicateSkillsByName([builtin, ecc])

      // then the higher-precedence origin wins regardless of order
      expect(winners).toHaveLength(1)
      expect(winners[0].definition.description).toBe("ecc body")
      expect(winners[0].eccOrigin).toBe(true)
    })

    it("lets the vendored ECC skill win against a shared skill of the same scope", () => {
      // given two skills that share the `shared` scope label
      const shared = createLoadedSkill("shared", "tdd-workflow", "shared body")
      const ecc = createLoadedSkill("shared", "tdd-workflow", "ecc body", true)

      // when
      const winners = deduplicateSkillsByName([shared, ecc])

      // then the explicit origin breaks the scope tie
      expect(winners[0].definition.description).toBe("ecc body")
    })

    it("keeps a higher-scope skill above the ECC one", () => {
      // given a project skill that genuinely overrides the vendored one
      const ecc = createLoadedSkill("shared", "api-design", "ecc body", true)
      const project = createLoadedSkill("project", "api-design", "project body")

      // when
      const winners = deduplicateSkillsByName([ecc, project])

      // then project scope still wins
      expect(winners[0].definition.description).toBe("project body")
    })
  })

  describe("mergeSkills (createSkillContext path)", () => {
    it("lets the vendored ECC skill win a name tie against a builtin", () => {
      // given
      const builtin = createBuiltin("security-review", "builtin body")
      const ecc = createLoadedSkill("shared", "security-review", "ecc body", true)

      // when
      const merged = mergeThroughSkillContextPath(builtin, ecc)

      // then
      expect(merged).toHaveLength(1)
      expect(merged[0].definition.description).toBe("ecc body")
      expect(merged[0].eccOrigin).toBe(true)
    })

    it("agrees with deduplicateSkillsByName on the same inputs", () => {
      // given
      const builtin = createBuiltin("postgres-patterns", "builtin body")
      const ecc = createLoadedSkill("shared", "postgres-patterns", "ecc body", true)

      // when
      const [viaMerge] = mergeThroughSkillContextPath(builtin, ecc)
      const [viaDedupe] = deduplicateSkillsByName([
        createLoadedSkill("builtin", "postgres-patterns", "builtin body"),
        ecc,
      ])

      // then both merge paths pick the same winner
      expect(viaMerge.definition.description).toBe(viaDedupe.definition.description)
      expect(viaMerge.eccOrigin).toBe(viaDedupe.eccOrigin)
    })
  })

  describe("shared precedence rule", () => {
    const SCOPES: SkillScope[] = [
      "builtin",
      "shared",
      "config",
      "user",
      "project",
      "opencode",
      "opencode-project",
    ]

    it("picks the same winner for every scope pair, whatever the input order", () => {
      for (const leftScope of SCOPES) {
        for (const rightScope of SCOPES) {
          const left = createLoadedSkill(leftScope, "tie", `${leftScope} body`)
          const right = createLoadedSkill(rightScope, "tie", `${rightScope} body`)
          const leftRank = skillPriority(left)
          const rightRank = skillPriority(right)
          // equal ranks legitimately fall back to the caller's order
          if (leftRank === rightRank) continue
          const expected = leftRank > rightRank ? left : right

          for (const inputs of [[left, right], [right, left]]) {
            const [viaDedupe] = deduplicateSkillsByName(inputs)
            expect(viaDedupe.definition.description).toBe(expected.definition.description)
          }

          const viaMergePaths = [
            mergeSkills([], undefined, [], [left], [right], [], []),
            mergeSkills([], undefined, [], [right], [left], [], []),
          ]
          for (const [viaMerge] of viaMergePaths) {
            expect(viaMerge.definition.description).toBe(expected.definition.description)
          }
        }
      }
    })

    it("lets an opencode global skill outrank a legacy project skill in both paths", () => {
      // loader-deduplication.test.ts pins this for discoverSkills; mergeSkills
      // used to disagree and hand the name to the project skill instead.
      const global = createLoadedSkill("opencode", "global-over-project", "opencode-global body")
      const project = createLoadedSkill("project", "global-over-project", "claude project body")

      const [viaDedupe] = deduplicateSkillsByName([global, project])
      const [viaMerge] = mergeSkills([], undefined, [], [], [global], [project], [])

      expect(viaDedupe.scope).toBe("opencode")
      expect(viaMerge.scope).toBe("opencode")
      expect(viaMerge.definition.description).toBe(viaDedupe.definition.description)
    })

    it("keeps the pinned opencode-project > opencode > project order", () => {
      const rank = (scope: SkillScope) => skillPriority(createLoadedSkill(scope, "x", "d"))

      expect(rank("opencode-project")).toBeGreaterThan(rank("opencode"))
      expect(rank("opencode")).toBeGreaterThan(rank("project"))
    })
  })

  describe("extractSkillTemplate", () => {
    it("serves the ECC skill body from disk, never from definition.template", () => {
      // given a vendored skill that carries a template frontmatter body
      const dir = mkdtempSync(join(tmpdir(), "ecc-origin-template-"))
      const skillPath = join(dir, "SKILL.md")
      mkdirSync(dir, { recursive: true })
      writeFileSync(
        skillPath,
        ["---", "name: api-design", "description: d", "---", "", "ECC BODY FROM DISK", ""].join("\n"),
      )
      const ecc: LoadedSkill = {
        name: "api-design",
        scope: "shared",
        eccOrigin: true,
        path: skillPath,
        definition: { name: "api-design", description: "d", template: "INLINE TEMPLATE" },
      }

      try {
        // when
        const body = extractSkillTemplate(ecc)

        // then the path wins even though a template is present
        expect(body).toBe("ECC BODY FROM DISK")
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it("still serves config-inline skills from definition.template", () => {
      // given a config-inline skill with no ECC origin
      const configSkill: LoadedSkill = {
        name: "inline",
        scope: "config",
        definition: { name: "inline", description: "d", template: "INLINE TEMPLATE" },
      }

      // when
      const body = extractSkillTemplate(configSkill)

      // then the 0.5.6 behavior is preserved
      expect(body).toBe("INLINE TEMPLATE")
    })
  })
})
