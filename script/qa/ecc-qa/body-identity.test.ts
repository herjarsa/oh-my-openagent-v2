import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expectedServedBody, servedBodyIdentical } from "./body-identity.mjs"

const REPO = join(import.meta.dir, "..", "..", "..")
const ECC_SKILL = join(REPO, "packages", "shared-skills", "ecc-skills", "verification-loop", "SKILL.md")
const OTHER_SKILL = join(REPO, "packages", "shared-skills", "ecc-skills", "security-review", "SKILL.md")
const CR = String.fromCharCode(13)
const LF = String.fromCharCode(10)

// Mirrors what the skill tool returns: header, base directory, then the body
// (packages/omo-opencode/src/tools/skill/tools.ts, output.join(newline)).
function servedOutput(name: string, body: string): string {
  return [`## Skill: ${name}`, "", `**Base directory**: ${join(REPO, "packages", "shared-skills", "ecc-skills", name)}`, "", body].join(LF)
}

describe("ecc qa body identity", () => {
  test("#given the vendored ECC body served verbatim #when identity is checked #then it passes", () => {
    // given
    const source = readFileSync(ECC_SKILL, "utf8")

    // when
    const result = servedBodyIdentical(servedOutput("verification-loop", expectedServedBody(source)), source)

    // then
    expect(result.ok).toBe(true)
    expect(result.reason).toBe("")
  })

  test("#given a same-name skill served from a different body #when identity is checked #then it fails", () => {
    // given a shadowing skill body: the name matches, the content does not
    const source = readFileSync(ECC_SKILL, "utf8")
    const shadowBody = readFileSync(OTHER_SKILL, "utf8")

    // when
    const result = servedBodyIdentical(servedOutput("verification-loop", expectedServedBody(shadowBody)), source)

    // then
    expect(result.ok).toBe(false)
    expect(result.reason).toContain("source body")
  })

  test("#given only a leading excerpt of the body #when identity is checked #then an excerpt is not identity", () => {
    // given the old heuristic only looked at the first 50 characters
    const source = readFileSync(ECC_SKILL, "utf8")
    const excerpt = expectedServedBody(source).slice(0, 60)

    // when
    const result = servedBodyIdentical(servedOutput("verification-loop", excerpt), source)

    // then
    expect(result.ok).toBe(false)
  })

  test("#given the served body reaches the harness with CRLF line endings #when identity is checked #then it still passes", () => {
    // given
    const source = readFileSync(ECC_SKILL, "utf8")
    const crlfServed = servedOutput("verification-loop", expectedServedBody(source)).split(LF).join(CR + LF)

    // when
    const result = servedBodyIdentical(crlfServed, source)

    // then
    expect(result.ok).toBe(true)
  })

  test("#given the vendored SKILL.md that starts with a BOM #when the expected body is computed #then the frontmatter is not part of it", () => {
    // given the real ECC source file, which begins with a UTF-8 BOM
    const source = readFileSync(ECC_SKILL, "utf8")

    // when
    const body = expectedServedBody(source)

    // then
    expect(body.startsWith("# Verification Loop Skill")).toBe(true)
    expect(body.includes("name: verification-loop")).toBe(false)
  })

  test("#given a source without frontmatter #when the expected body is computed #then the whole document is the body", () => {
    // given
    const markdown = `# Heading${LF}${LF}body line`

    // when / then
    expect(expectedServedBody(markdown)).toBe(`# Heading${LF}${LF}body line`)
  })
})
