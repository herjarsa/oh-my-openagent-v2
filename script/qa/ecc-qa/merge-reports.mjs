#!/usr/bin/env node
// Merge per-case ECC QA reports into one matrix report.
//
// Docker Desktop kills the engine under sustained load, so a full 14-case run
// inside one container loses everything when it dies. Each case is therefore run
// in its own container (run.sh --case <slug>) and this script stitches the
// per-case reports back together. The merged report records the batches it came
// from so the artifact never pretends to be one uninterrupted run.
//
//   node .omo/tools/merge-ecc-reports.mjs --in .omo/evidence/x/batch --out .omo/evidence/x/final/ecc-qa.json

import fs from "node:fs"
import path from "node:path"

const CASE_ORDER = [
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

function parseArgs(argv) {
  const parsed = {}
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--in") parsed.in = argv[++index]
    else if (argv[index] === "--out") parsed.out = argv[++index]
  }
  if (!parsed.in || !parsed.out) {
    console.error("usage: merge-ecc-reports.mjs --in <batch dir> --out <report path>")
    process.exit(2)
  }
  return parsed
}

const args = parseArgs(process.argv.slice(2))

if (!fs.existsSync(args.in)) {
  console.error(`[merge] missing input directory: ${args.in}`)
  process.exit(2)
}

const batches = []
const caseByName = new Map()

for (const entry of fs.readdirSync(args.in, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const reportPath = path.join(args.in, entry.name, "ecc-qa.json")
  if (!fs.existsSync(reportPath)) {
    console.error(`[merge] skip ${entry.name}: no ecc-qa.json`)
    continue
  }
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"))
  batches.push({
    batch: entry.name,
    generatedAt: report.generatedAt,
    total: report.total,
    passed: report.passed,
    failed: report.failed,
  })
  for (const result of report.cases) {
    const previous = caseByName.get(result.case)
    if (previous) {
      console.error(`[merge] duplicate case ${result.case}; keeping the first (${entry.name})`)
      continue
    }
    caseByName.set(result.case, result)
  }
}

const ordered = []
for (const slug of CASE_ORDER) {
  const found = caseByName.get(slug)
  if (found) ordered.push(found)
}
for (const [slug, result] of caseByName) {
  if (!CASE_ORDER.includes(slug)) ordered.push(result)
}

const missing = CASE_ORDER.filter((slug) => !caseByName.has(slug))
if (missing.length > 0) {
  console.error(`[merge] missing cases: ${missing.join(", ")}`)
  process.exit(1)
}

const report = {
  generatedAt: new Date().toISOString(),
  repo: ordered[0]?.repo ?? null,
  mergedFrom: batches,
  cases: ordered,
  total: ordered.length,
  subRuns: ordered.reduce((total, result) => total + result.variants.length, 0),
  passed: ordered.filter((result) => result.checks.every((check) => check.ok)).length,
  failed: ordered.filter((result) => !result.checks.every((check) => check.ok)).length,
}

fs.mkdirSync(path.dirname(args.out), { recursive: true })
fs.writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`)
console.log(
  `[merge] ${report.total} cases, ${report.subRuns} sub-runs, ${report.passed} passed, ${report.failed} failed -> ${args.out}`,
)
if (report.failed > 0) process.exit(1)
