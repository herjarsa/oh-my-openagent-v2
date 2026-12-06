import type { LoadedSkill, SkillScope } from "../types"

/**
 * The single rank table behind both merge paths (`mergeSkills` for the skill
 * context, `deduplicateSkillsByName` for discovery).
 *
 * The numbers mirror the order those paths list their sources in, and
 * `loader-deduplication.test.ts` pins the two claims that were previously only
 * expressible as list positions: `opencode-project > opencode > project`, and
 * an OpenCode global skill outranks a legacy Claude project skill. Ranking
 * `project` above `opencode` — as this table once did — made the ordered path
 * and the priority path pick different winners for the same pair of skills.
 */
export const SCOPE_PRIORITY: Record<SkillScope, number> = {
  builtin: 1,
  shared: 1,
  config: 2,
  user: 3,
  project: 4,
  opencode: 5,
  "opencode-project": 6,
}

/**
 * Vendored ECC skills keep the `shared` scope label (they ship next to the
 * shared skill tree) but must outrank builtin/shared on a name tie: otherwise
 * the builtin body shadows the vendored one and neither the guide, the router
 * nor the skill tool ever serve the ECC content.
 *
 * The rank is expressed as an explicit origin rather than by relabeling the
 * scope, because `scope` also steers template extraction (skill-body.ts) where
 * `config` means "inline template from config", not "higher precedence".
 */
export const ECC_ORIGIN_PRIORITY: number = SCOPE_PRIORITY.config

export function skillPriority(skill: Pick<LoadedSkill, "scope" | "eccOrigin">): number {
  const scopePriority = SCOPE_PRIORITY[skill.scope]
  return skill.eccOrigin ? Math.max(scopePriority, ECC_ORIGIN_PRIORITY) : scopePriority
}

/**
 * The one precedence rule both paths apply: a candidate replaces the incumbent
 * only when it ranks strictly higher. Equal ranks keep whatever the caller
 * listed first, which is how same-scope duplicates (two directories of one
 * scope, or two `config` sources) stay ordered by discovery position.
 */
export function outranks(
  candidate: Pick<LoadedSkill, "scope" | "eccOrigin">,
  incumbent: Pick<LoadedSkill, "scope" | "eccOrigin">,
): boolean {
  return skillPriority(candidate) > skillPriority(incumbent)
}
