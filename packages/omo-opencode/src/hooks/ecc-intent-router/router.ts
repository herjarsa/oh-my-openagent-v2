import { ECC_INTENT_PATTERNS } from "./intent-patterns"

export interface EccRoute {
  readonly intent: string
  readonly skill: string
  readonly matched: string
}

/**
 * Maps request text to the single highest-priority ECC skill that the caller
 * is allowed to load. A pattern whose skill is not allowed keeps scanning, so
 * an unavailable skill never blocks a lower-priority route.
 */
export function routeEccIntent(text: string, allowedSkills: ReadonlySet<string>): EccRoute | null {
  if (text.trim().length === 0) return null

  for (const pattern of ECC_INTENT_PATTERNS) {
    if (!allowedSkills.has(pattern.skill)) continue

    for (const regex of pattern.patterns) {
      const match = regex.exec(text)
      if (match !== null) {
        return { intent: pattern.intent, skill: pattern.skill, matched: match[0] }
      }
    }
  }

  return null
}
