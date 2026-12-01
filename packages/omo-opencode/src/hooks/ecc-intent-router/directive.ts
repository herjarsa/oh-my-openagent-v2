import type { EccRoute } from "./router"

export const ECC_ROUTE_MARKER = "ECC_ROUTE"

/**
 * Built from the marker constant so the parse side cannot drift from the
 * emit side. No `g` flag: the pattern is reused across calls and must stay
 * stateless.
 */
const ECC_ROUTE_DIRECTIVE_PATTERN = new RegExp(`${ECC_ROUTE_MARKER} intent=(\\S+) skill=(\\S+)`)

export function formatEccRouteDirective(route: EccRoute): string {
  return (
    `<!-- ${ECC_ROUTE_MARKER} intent=${route.intent} skill=${route.skill} -->\n` +
    `ECC intent routing: this request matches intent \`${route.intent}\`. ` +
    `Load the skill \`${route.skill}\` with the \`skill\` tool before proceeding.`
  )
}

export function parseEccRouteDirective(text: string): EccRoute | null {
  const match = ECC_ROUTE_DIRECTIVE_PATTERN.exec(text)
  if (match === null) return null

  return { intent: match[1], skill: match[2], matched: "" }
}
