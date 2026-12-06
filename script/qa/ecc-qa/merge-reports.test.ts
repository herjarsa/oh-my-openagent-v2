import { describe, expect, it } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const SCRIPT = join(import.meta.dir, "merge-reports.mjs")

const ALL_CASES = [
  "skill-ecc",
  "guard-destructive",
  "guard-commit-quality",
  "guard-config-protection",
  "guard-doc-file-warning",
  "profiles-empty",
  "profile-unknown",
  "disabled-skills",
  "user-wins",
  "route-implement",
  "route-verify",
  "route-security",
  "offgate-would-route",
  "route-none",
]

function caseResult(slug: string, variants = 1, ok = true) {
  return {
    case: slug,
    variants: Array.from({ length: variants }, (_, index) => ({ label: `v${index}` })),
    checks: [{ name: "sample", ok }],
    facts: {},
  }
}

function report(cases: ReturnType<typeof caseResult>[]) {
  return {
    generatedAt: "2026-12-05T00:00:00.000Z",
    repo: "/repo",
    cases,
    total: cases.length,
    subRuns: cases.reduce((sum, entry) => sum + entry.variants.length, 0),
    passed: cases.filter((entry) => entry.checks.every((check) => check.ok)).length,
    failed: cases.filter((entry) => entry.checks.every((check) => check.ok) === false).length,
  }
}

function writeBatch(root: string, name: string, cases: ReturnType<typeof caseResult>[]) {
  const directory = join(root, name)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, "ecc-qa.json"), `${JSON.stringify(report(cases), null, 2)}\n`)
}

function run(inDirectory: string, outPath: string) {
  return spawnSync(process.execPath, [SCRIPT, "--in", inDirectory, "--out", outPath], {
    encoding: "utf8",
  })
}

describe("merge-reports", () => {
  describe("#given every case reported across several batches", () => {
    it("#then emits one matrix report in canonical order with the batch record", () => {
      const root = mkdtempSync(join(tmpdir(), "ecc-merge-"))
      const inDirectory = join(root, "batch")
      writeBatch(inDirectory, "b3", [caseResult("route-none", 1), caseResult("guard-destructive", 2)])
      writeBatch(inDirectory, "b1", [caseResult("skill-ecc", 2), caseResult("profiles-empty", 1)])
      writeBatch(
        inDirectory,
        "b2",
        ALL_CASES.filter((slug) => ["skill-ecc", "guard-destructive", "profiles-empty", "route-none"].includes(slug) === false).map(
          (slug) => caseResult(slug),
        ),
      )
      const outPath = join(root, "final", "ecc-qa.json")

      const result = run(inDirectory, outPath)

      expect(result.status).toBe(0)
      const merged = JSON.parse(readFileSync(outPath, "utf8"))
      expect(merged.cases.map((entry: { case: string }) => entry.case)).toEqual(ALL_CASES)
      expect(merged.total).toBe(14)
      expect(merged.subRuns).toBe(16)
      expect(merged.passed).toBe(14)
      expect(merged.failed).toBe(0)
      expect(merged.mergedFrom.map((entry: { batch: string }) => entry.batch).sort()).toEqual([
        "b1",
        "b2",
        "b3",
      ])
    })
  })

  describe("#given a case never reported", () => {
    it("#then exits non-zero and names the missing case", () => {
      const root = mkdtempSync(join(tmpdir(), "ecc-merge-"))
      const inDirectory = join(root, "batch")
      writeBatch(inDirectory, "b1", [caseResult("skill-ecc")])
      const outPath = join(root, "final", "ecc-qa.json")

      const result = run(inDirectory, outPath)

      expect(result.status).toBe(1)
      expect(result.stderr).toContain("missing cases")
      expect(result.stderr).toContain("guard-destructive")
    })
  })

  describe("#given a failing case", () => {
    it("#then the merged report carries the failure and exits non-zero", () => {
      const root = mkdtempSync(join(tmpdir(), "ecc-merge-"))
      const inDirectory = join(root, "batch")
      for (const slug of ALL_CASES) {
        writeBatch(inDirectory, `b-${slug}`, [caseResult(slug, 1, slug !== "guard-doc-file-warning")])
      }
      const outPath = join(root, "final", "ecc-qa.json")

      const result = run(inDirectory, outPath)

      expect(result.status).toBe(1)
      const merged = JSON.parse(readFileSync(outPath, "utf8"))
      expect(merged.failed).toBe(1)
      expect(merged.passed).toBe(13)
    })
  })
})
