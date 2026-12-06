import { ECC_PROFILES, resolveEccProfiles } from "@oh-my-opencode/skills-loader-core/opencode-skill-loader/loader"
import type { AvailableSkill } from "./dynamic-agent-prompt-types"

/**
 * ECC agent notes (Momus, Oracle, Prometheus, Sisyphus-Junior) are static text,
 * so they may only render when the configured ECC profiles name at least one
 * loadable profile. `[]` disables ECC entirely, and an unknown profile name
 * contributes no skills, so both must hide the notes.
 */
export function hasEccProfiles(
  eccProfiles?: readonly string[],
  disabledSkills?: ReadonlySet<string>,
): boolean {
  return resolveEccProfiles(eccProfiles).some((profile) => {
    const spec = ECC_PROFILES[profile]
    if (spec === null) return true
    if (spec === undefined || spec.length === 0) return false
    if (disabledSkills === undefined || disabledSkills.size === 0) return true
    return spec.some((skill) => !disabledSkills.has(skill))
  })
}

export const ECC_SKILL_TRIGGERS: Readonly<Record<string, string>> = {
  "tdd-workflow": "Implementing features/fixes - write tests first, then code.",
  "verification-loop": "Before claiming a task is complete - run verification.",
  "security-review": "Security-sensitive changes or before shipping.",
  "e2e-testing": "UI/flow changes - exercise the real surface.",
  "eval-harness": "Assessing quality/robustness of a change.",
  "deep-research": "Complex investigation or unfamiliar territory.",
  "architecture-decision-records": "When an architecture decision is made.",
  "codebase-onboarding": "Entering an unfamiliar codebase.",
  "context-budget": "When context/token budget is tight.",
  "conventional-commit-review": "Before committing - commit quality check (also enforced by hook).",
  "git-workflow": "Git operations and branching.",
  "continuous-learning": "Capturing learnings from the session.",
  "strategic-compact": "When compacting context.",
  "iterative-retrieval": "Iterative search/refinement loops.",
  "production-audit": "Production-readiness checks before shipping.",
  "delivery-gate": "Delivery quality gate.",
  "agent-self-evaluation": "Reviewing your own work before reporting done.",
  "blueprint": "Turning a one-line objective into a multi-session construction plan.",
  "change-impact": "Before changing code, data or interfaces - evidence-backed impact analysis.",
  "contract-first": "Frontend/backend or service-to-service work needing one authoritative contract.",
  "database-migrations": "Any schema change - forward-only, reversible, expand-contract.",
  "api-design": "Designing or adding API endpoints and schemas.",
  "backend-patterns": "Service, repository or event-sourcing design decisions.",
  "frontend-patterns": "React/Next.js component, state and UI patterns.",
  "react-performance": "React rendering or bundle performance problems.",
  "accessibility": "Auditing or implementing accessible UI (WCAG 2.2 AA).",
  "coding-standards": "Baseline conventions for naming, immutability, generics, streams.",
  "agent-introspection-debugging": "Debugging an agent failure - capture, diagnose, contained recovery.",
  "benchmark-optimization-loop": "Optimizing a measured benchmark metric.",
  "documentation-lookup": "Needing current library/framework docs instead of training data.",
  "docker-patterns": "Dockerfiles, Compose harnesses, container hardening.",
  "kubernetes-patterns": "K8s workloads, RBAC, probes, autoscaling, kubectl debugging.",
  "deployment-patterns": "Production deploys, rollbacks, canary releases.",
  "github-ops": "Issue triage, PR management, CI/CD automation on GitHub.",
  "postgres-patterns": "PostgreSQL schema design, indexing, query optimization, pooling.",
  "agent-security-hardening": "Hardening an agent that processes untrusted content or invokes tools.",
  "agentic-engineering": "Eval-first execution, decomposition and cost-aware model routing.",
}

/**
 * Row order comes from the loaded core profile, not from the trigger table, so
 * the guide cannot drift from what `discoverEccSkills` actually loads. The
 * catalog test still pins the two lists to each other.
 *
 * Note the deliberate split: the intent router routes 16 of these 37 names, the
 * remaining 21 are guide-only and reachable through the `skill` tool by name.
 */
const ECC_CORE_ORDER: readonly string[] = ECC_PROFILES.core ?? []

const GUIDE_HEADER =
  "### ECC Skill Usage (PROACTIVE - use, don't just list)\n\n" +
  "The following Everything Claude Code (ECC) skills are available. **Invoke them proactively** at the matching moment rather than waiting to be asked - they encode battle-tested workflows:\n\n"

const GUIDE_FOOTER =
  "\n\n> These are capabilities, not suggestions. When a trigger matches, load the skill via the `skill` tool and follow it. ECC rules (common + typescript) are also auto-injected into context when reading/editing files."

/**
 * `allowedSkills` is the caller's narrowing and is required on purpose: an agent
 * prompt that names no skills must render no rows, so omitting the list can
 * never expand a small prompt into the whole 37-row table.
 */
export function buildEccSkillUsageGuide(
  availableSkills: AvailableSkill[],
  allowedSkills: readonly string[],
): string {
  const allowedSet = new Set(allowedSkills ?? [])
  const eccSkills = availableSkills.filter(
    (skill) => skill.ecc === true && allowedSet.has(skill.name),
  )
  if (eccSkills.length === 0) return ""

  const availableNames = new Set(eccSkills.map((skill) => skill.name))
  const rows: string[] = []
  for (const name of ECC_CORE_ORDER) {
    if (!availableNames.has(name)) continue
    const trigger = ECC_SKILL_TRIGGERS[name]
    if (trigger !== undefined) {
      rows.push("- `" + name + "` - " + trigger)
    }
  }

  if (rows.length === 0) {
    for (const skill of eccSkills) {
      rows.push("- `" + skill.name + "` - " + (skill.description || "ECC skill available on demand."))
    }
  }

  return GUIDE_HEADER + rows.join("\n") + GUIDE_FOOTER
}
