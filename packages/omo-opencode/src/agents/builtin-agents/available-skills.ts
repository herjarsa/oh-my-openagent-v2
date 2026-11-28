import type { AvailableSkill } from "../dynamic-agent-prompt-builder"
import type { BrowserAutomationProvider } from "../../config/schema"
import type { LoadedSkill, SkillScope } from "../../features/opencode-skill-loader/types"
import { isDisabledSkillAlias } from "../../features/opencode-skill-loader"
import { createBuiltinSkills } from "@oh-my-opencode/skills-loader-core/builtin-skills"

function mapScopeToLocation(scope: SkillScope): AvailableSkill["location"] {
  if (scope === "user" || scope === "opencode") return "user"
  if (scope === "project" || scope === "opencode-project") return "project"
  return "plugin"
}

function isEccSkill(skill: LoadedSkill): boolean {
  const path = skill.path ?? skill.resolvedPath ?? ""
  return path.includes("ecc-skills") || path.includes("ecc_skills")
}

export function buildAvailableSkills(
  discoveredSkills: LoadedSkill[],
  browserProvider?: BrowserAutomationProvider,
  disabledSkills?: Set<string>,
  teamModeEnabled?: boolean,
  agentName?: string,
): AvailableSkill[] {
  const builtinSkills = createBuiltinSkills({ browserProvider, disabledSkills, teamModeEnabled })
  const builtinSkillNames = new Set(builtinSkills.map(s => s.name))

  const builtinAvailable: AvailableSkill[] = builtinSkills.map((skill) => ({
    name: skill.name,
    description: skill.description,
    location: "plugin" as const,
  }))

  const discoveredAvailable: AvailableSkill[] = discoveredSkills
    .filter(s => {
      if (disabledSkills && isDisabledSkillAlias(s, disabledSkills)) return false
      // If the skill declares an agent restriction and we know the current agent,
      // exclude skills that don't belong to this agent.
      if (agentName && s.definition.agent && s.definition.agent !== agentName) return false
      return true
    })
    .map((skill) => ({
      name: skill.name,
      description: skill.definition.description ?? "",
      location: mapScopeToLocation(skill.scope),
      ...(isEccSkill(skill) ? { ecc: true as const } : {}),
    }))

  const skillMap = new Map<string, AvailableSkill>()
  builtinAvailable.forEach(skill => skillMap.set(skill.name, skill))
  discoveredAvailable.forEach(skill => {
    const existing = skillMap.get(skill.name)
    if (!existing || skill.location !== "plugin") {
      skillMap.set(skill.name, skill)
    }
  })

  return [...skillMap.values()]
}
