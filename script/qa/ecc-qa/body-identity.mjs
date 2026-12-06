// Byte-level identity check for the body a routed skill actually serves.
//
// The probe used to accept a skill result if it merely contained the skill's
// first heading, so a same-name builtin skill shadowing the vendored ECC one
// still passed. This compares the served text against the source SKILL.md body
// itself: same characters, not a 50-character heuristic.

const CR = String.fromCharCode(13)
const LF = String.fromCharCode(10)
const CRLF = CR + LF
const BOM_PREFIX = String.fromCharCode(0xfeff)

function normalizeLineEndings(text) {
  return text.split(CRLF).join(LF)
}

// Mirrors the served body: frontmatter stripped, then trimmed
// (skills-loader-core loaded-skill-template-extractor.ts).
export function expectedServedBody(markdown) {
  // The vendored ECC SKILL.md files start with a UTF-8 BOM, so the frontmatter
  // fence only matches after it is removed. Missing this made the "expected"
  // body include the frontmatter, which no served body ever contains.
  const normalized = normalizeLineEndings(markdown).replace(BOM_PREFIX, "")
  const lines = normalized.split(LF)
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1)
    if (end > 0) return lines.slice(end + 1).join(LF).trim()
  }
  return normalized.trim()
}

export function servedBodyIdentical(servedOutput, sourceMarkdown) {
  const expected = expectedServedBody(sourceMarkdown)
  if (expected.length === 0) {
    return { ok: false, reason: "source skill body is empty" }
  }

  const served = normalizeLineEndings(servedOutput)
  if (served.includes(expected)) return { ok: true, reason: "" }

  const firstLine = expected.split(LF, 1)[0]
  const headingServed = served.includes(firstLine)
  return {
    ok: false,
    reason:
      `served output does not carry the ${expected.length}-character source body` +
      (headingServed ? " (the heading matched but the body did not: shadowed skill)" : ""),
  }
}
