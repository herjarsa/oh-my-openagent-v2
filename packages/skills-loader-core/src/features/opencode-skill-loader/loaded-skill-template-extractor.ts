import { readFileSync } from "node:fs"
import { parseFrontmatter } from "@oh-my-opencode/utils"
import type { LoadedSkill } from "./types"

export function extractSkillTemplate(skill: LoadedSkill): string {
  // Only config-inline skills carry their body in `definition.template`. ECC
  // skills are path-based even though they outrank shared skills, so their body
  // must come from disk (see eccOrigin in merger/scope-priority.ts).
  if (!skill.eccOrigin && skill.scope === "config" && skill.definition.template) {
    return skill.definition.template
  }

  if (skill.path) {
    const content = readFileSync(skill.path, "utf-8")
    const { body } = parseFrontmatter(content)
		return body.trim()
	}
	return skill.definition.template || ""
}
