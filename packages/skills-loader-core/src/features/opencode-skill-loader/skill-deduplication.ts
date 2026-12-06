import type { LoadedSkill } from "./types"
import { outranks } from "./merger/scope-priority"

/**
 * Name deduplication for the discovery path. A name tie is settled with the
 * same `outranks` rule `mergeSkills` uses, so discovery and the skill context
 * agree on the winner for any pair of scopes instead of agreeing only when one
 * of the two skills is ECC.
 *
 * Equal ranks (two directories of one scope, or `builtin` vs `shared`) still
 * keep the first skill the caller listed, so `discoverSkills` keeps honoring
 * its source order for duplicates the rank table cannot distinguish.
 */
export function deduplicateSkillsByName(skills: LoadedSkill[]): LoadedSkill[] {
  const winner = new Map<string, LoadedSkill>()
  const order: string[] = []
  for (const skill of skills) {
    const existing = winner.get(skill.name)
    if (existing === undefined) {
      winner.set(skill.name, skill)
      order.push(skill.name)
      continue
    }
    if (outranks(skill, existing)) {
      winner.set(skill.name, skill)
    }
  }

  return order.map((name) => winner.get(name) as LoadedSkill)
}
