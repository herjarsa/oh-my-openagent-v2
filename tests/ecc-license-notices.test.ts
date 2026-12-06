/**
 * ECC sub-license gate.
 *
 * The vendored ECC pack mixes licenses: 19 of its 311 skills declare their own, and
 * one of those (osint-investigation) is CC BY-SA 4.0 inside a pack whose own license
 * is MIT. `THIRD-PARTY-NOTICES.md` is the only place a redistributor reads that from,
 * so a license that exists on disk and not in the notices is a compliance hole that
 * nothing else in the suite would notice.
 *
 * The gate is deliberately two-layered:
 *
 * - `collectEccLicenseDeclarations` turns files into declarations (pure).
 * - `findUndeclaredLicenses` compares declarations against the notices (pure).
 * - One integration test runs both over the real tree and the real notices.
 *
 * Splitting it this way lets the pure half be tested with synthetic inputs, so the
 * gate itself is proven to fail on an undeclared license instead of only being
 * observed passing on the tree as it happens to be today.
 */
import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"

type EccFile = { path: string; contents: string }

type LicenseDeclaration = { path: string; license: string }

type NoticeProblem = {
  path: string
  license: string
  reason: "undeclared" | "mismatch" | "unrecognized"
}

const ECC_CONTENT_ROOTS = ["ecc-skills", "ecc-agents", "ecc-commands", "ecc-rules"] as const
const LICENSE_FILE_RE = /^(LICENSE|COPYING|NOTICE)(\.txt)?$/i
const FRONTMATTER_LICENSE_RE = /^license:\s*(\S+)\s*$/m

function repoRootFrom(start: string): string {
  let dir = start
  for (;;) {
    if (existsSync(path.join(dir, "bun.lock")) || existsSync(path.join(dir, ".git"))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) throw new Error("repo root sentinel not found")
    dir = parent
  }
}

const WORKSPACE_ROOT = repoRootFrom(import.meta.dir)
const SHARED_SKILLS_ROOT = path.join(WORKSPACE_ROOT, "packages", "shared-skills")
const NOTICES_PATH = path.join(WORKSPACE_ROOT, "THIRD-PARTY-NOTICES.md")

/**
 * The license family a license file body belongs to, or undefined when the body is
 * not one this gate knows how to name. An unknown body is a failure, not a pass:
 * silently accepting it is how an unnoticed license change ships.
 */
export function detectLicenseFamily(contents: string): string | undefined {
  if (/Creative Commons Attribution-ShareAlike 4\.0/i.test(contents)) return "CC-BY-SA-4.0"
  if (/Apache License[\s\S]{0,40}Version 2\.0/i.test(contents)) return "Apache-2.0"
  if (/Permission is hereby granted, free of charge/i.test(contents)) return "MIT"
  return undefined
}

/**
 * Every license the vendored ECC content declares: a `license:` field in a
 * `SKILL.md` frontmatter, or a license file body. Paths are repo-relative posix.
 */
export function collectEccLicenseDeclarations(files: EccFile[]): LicenseDeclaration[] {
  const declarations: LicenseDeclaration[] = []
  for (const file of files) {
    const basename = file.path.slice(file.path.lastIndexOf("/") + 1)

    if (basename === "SKILL.md") {
      const frontmatter = file.contents.split("\n").slice(0, 30).join("\n")
      const match = frontmatter.match(FRONTMATTER_LICENSE_RE)
      if (match) declarations.push({ path: file.path, license: match[1] })
      continue
    }

    if (!LICENSE_FILE_RE.test(basename)) continue
    const detected = detectLicenseFamily(file.contents)
    declarations.push({ path: file.path, license: detected ?? "UNRECOGNIZED" })
  }
  return declarations.sort((left, right) => left.path.localeCompare(right.path))
}

/** Declarations that the notices do not state, state differently, or cannot name. */
export function findUndeclaredLicenses(
  noticesText: string,
  declarations: LicenseDeclaration[],
): NoticeProblem[] {
  const problems: NoticeProblem[] = []
  for (const declaration of declarations) {
    if (declaration.license === "UNRECOGNIZED") {
      problems.push({ ...declaration, reason: "unrecognized" })
      continue
    }
    const escapedPath = declaration.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const escapedLicense = declaration.license.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const exact = new RegExp(`^- \`${escapedPath}\`: ${escapedLicense}\\b`, "m")
    if (exact.test(noticesText)) continue

    const anyLicense = new RegExp(`^- \`${escapedPath}\`: (.+)$`, "m")
    const stated = noticesText.match(anyLicense)
    problems.push({ ...declaration, reason: stated ? "mismatch" : "undeclared" })
  }
  return problems
}

function listEccFiles(): EccFile[] {
  const files: EccFile[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (!entry.isFile()) continue
      const basename = entry.name
      if (basename !== "SKILL.md" && !LICENSE_FILE_RE.test(basename)) continue
      files.push({
        path: path.relative(WORKSPACE_ROOT, full).split(path.sep).join("/"),
        contents: readFileSync(full, "utf8"),
      })
    }
  }
  for (const root of ECC_CONTENT_ROOTS) walk(path.join(SHARED_SKILLS_ROOT, root))
  return files
}

describe("ECC license gate logic", () => {
  test("#given a declaration the notices state #when compared #then no problem is reported", () => {
    // given
    const notices = "- `packages/shared-skills/ecc-skills/osint-investigation/SKILL.md`: CC-BY-SA-4.0\n"
    const declarations = [
      { path: "packages/shared-skills/ecc-skills/osint-investigation/SKILL.md", license: "CC-BY-SA-4.0" },
    ]

    // when
    const problems = findUndeclaredLicenses(notices, declarations)

    // then
    expect(problems).toEqual([])
  })

  test("#given a declaration the notices omit #when compared #then the path is reported as undeclared", () => {
    // given
    const notices = "- `packages/shared-skills/ecc-skills/other/SKILL.md`: MIT\n"
    const declarations = [
      { path: "packages/shared-skills/ecc-skills/osint-investigation/SKILL.md", license: "CC-BY-SA-4.0" },
    ]

    // when
    const problems = findUndeclaredLicenses(notices, declarations)

    // then
    expect(problems).toEqual([
      {
        path: "packages/shared-skills/ecc-skills/osint-investigation/SKILL.md",
        license: "CC-BY-SA-4.0",
        reason: "undeclared",
      },
    ])
  })

  test("#given a declaration the notices state differently #when compared #then the path is reported as a mismatch", () => {
    // given
    const notices = "- `packages/shared-skills/ecc-skills/osint-investigation/SKILL.md`: MIT\n"
    const declarations = [
      { path: "packages/shared-skills/ecc-skills/osint-investigation/SKILL.md", license: "CC-BY-SA-4.0" },
    ]

    // when
    const problems = findUndeclaredLicenses(notices, declarations)

    // then
    expect(problems).toEqual([
      {
        path: "packages/shared-skills/ecc-skills/osint-investigation/SKILL.md",
        license: "CC-BY-SA-4.0",
        reason: "mismatch",
      },
    ])
  })

  test("#given a license body the gate cannot name #when collected #then it is flagged instead of guessed", () => {
    // given
    const files = [
      {
        path: "packages/shared-skills/ecc-skills/some-skill/LICENSE",
        contents: "This software is released into the public domain by its authors.",
      },
    ]

    // when
    const declarations = collectEccLicenseDeclarations(files)
    const problems = findUndeclaredLicenses("", declarations)

    // then
    expect(declarations).toEqual([
      { path: "packages/shared-skills/ecc-skills/some-skill/LICENSE", license: "UNRECOGNIZED" },
    ])
    expect(problems.map((problem) => problem.reason)).toEqual(["unrecognized"])
  })

  test("#given a SKILL.md without a license field #when collected #then it contributes no declaration", () => {
    // given
    const files = [
      {
        path: "packages/shared-skills/ecc-skills/plain/SKILL.md",
        contents: "---\nname: plain\ndescription: no license here\n---\n\n# Plain\n",
      },
    ]

    // when
    const declarations = collectEccLicenseDeclarations(files)

    // then
    expect(declarations).toEqual([])
  })
})

describe("ECC license gate over the real tree", () => {
  test("#given the vendored ECC content #when compared with THIRD-PARTY-NOTICES.md #then every declared license is stated with its path", () => {
    // given
    const noticesText = readFileSync(NOTICES_PATH, "utf8")
    const declarations = collectEccLicenseDeclarations(listEccFiles())

    // when
    const problems = findUndeclaredLicenses(noticesText, declarations)

    // then
    expect(problems).toEqual([])
  })

  test("#given the vendored ECC content #when the skills are counted #then the notices' declared and inherited counts still add up", () => {
    // given
    const files = listEccFiles()
    const skillFiles = files.filter((file) => file.path.endsWith("/SKILL.md"))
    const declarations = collectEccLicenseDeclarations(files)
    const declaredSkillPaths = new Set(
      declarations.filter((entry) => entry.path.endsWith("/SKILL.md")).map((entry) => entry.path),
    )
    const noticesText = readFileSync(NOTICES_PATH, "utf8")

    // when
    const inherited = skillFiles.length - declaredSkillPaths.size
    const noticesClaim = noticesText.match(/\| MIT \(inherited from the pack\) \| (\d+) \|/m)

    // then
    expect(noticesClaim).not.toBeNull()
    expect(Number(noticesClaim?.[1])).toBe(inherited)
  })

  test("#given the notices #when the ECC section is read #then the pack license and this package's own license are both stated", () => {
    // given
    const noticesText = readFileSync(NOTICES_PATH, "utf8")
    const eccSection = noticesText.slice(noticesText.indexOf("### ECC (Everything Claude Code) content pack"))

    // when
    const statesPackLicense = /- Pack license: MIT/.test(eccSection)
    const statesOwnLicense = /- Our license: this package ships under `SUL-1\.0`/.test(eccSection)

    // then
    expect(statesPackLicense).toBe(true)
    expect(statesOwnLicense).toBe(true)
  })
})
