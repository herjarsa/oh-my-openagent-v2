import { describe, expect, it } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { LoadedSkill } from "../../features/opencode-skill-loader"
import { extractSkillBody } from "./skill-body"

describe("extractSkillBody with ECC origin", () => {
  it("serves the vendored body from disk instead of an inherited template", async () => {
    // given a vendored ECC skill that also carries definition.template
    const dir = mkdtempSync(join(tmpdir(), "ecc-skill-body-"))
    const skillPath = join(dir, "SKILL.md")
    writeFileSync(
      skillPath,
      ["---", "name: accessibility", "description: d", "---", "", "ECC SHIPPED BODY", ""].join("\n"),
    )
    const eccSkill: LoadedSkill = {
      name: "accessibility",
      scope: "shared",
      eccOrigin: true,
      path: skillPath,
      definition: { name: "accessibility", description: "d", template: "INLINE TEMPLATE" },
    }

    try {
      // when
      const body = await extractSkillBody(eccSkill)

      // then
      expect(body).toBe("ECC SHIPPED BODY")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it("keeps serving config-inline skills from their template", async () => {
    // given
    const configSkill: LoadedSkill = {
      name: "inline",
      scope: "config",
      definition: { name: "inline", description: "d", template: "INLINE TEMPLATE" },
    }

    // when
    const body = await extractSkillBody(configSkill)

    // then
    expect(body).toBe("INLINE TEMPLATE")
  })
})
