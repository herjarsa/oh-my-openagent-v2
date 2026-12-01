import type { LoadedSkill } from "./types"
import { skillPriority } from "./merger/scope-priority"

/**
 * An ECC-origin skill overrides an earlier winner when it ranks higher, so this
 * path agrees with `mergeSkills` on the name tie that matters (a vendored skill
 * must not be shadowed by a builtin of the same name).
 *
 * Non-ECC sources keep the caller's order: `discoverSkills` already lists them
 * by intended precedence (opencode global before legacy Claude project skills,
 * pinned by loader-deduplication.test.ts), and that order is not expressible in
 * `SCOPE_PRIORITY` for those two scopes. ECC is the one source appended after
 * the shared tree, so it carries the explicit rank instead of a list position.
 */
function shouldReplace(existing: LoadedSkill, candidate: LoadedSkill): boolean {
  const involvesEcc = candidate.eccOrigin === true || existing.eccOrigin === true
  if (!involvesEcc) return false
  return skillPriority(candidate) > skillPriority(existing)
}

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
    if (shouldReplace(existing, skill)) {
      winner.set(skill.name, skill)
    }
  }

  return order.map((name) => winner.get(name) as LoadedSkill)
}
