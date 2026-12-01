import { describe, expect, it } from "bun:test"
import { ECC_ROUTE_MARKER, formatEccRouteDirective, parseEccRouteDirective } from "./directive"
import { ECC_INTENT_PATTERNS } from "./intent-patterns"
import type { EccRoute } from "./router"
import { routeEccIntent } from "./router"

function allSkills(): ReadonlySet<string> {
  return new Set(ECC_INTENT_PATTERNS.map((pattern) => pattern.skill))
}

function requireRoute(text: string, allowedSkills: ReadonlySet<string> = allSkills()): EccRoute {
  const route = routeEccIntent(text, allowedSkills)
  if (route === null) throw new Error(`expected a route for: ${text}`)
  return route
}

interface IntentCase {
  readonly sentence: string
  readonly intent: string
  readonly skill: string
}

const ENGLISH_CASES: readonly IntentCase[] = [
  {
    sentence: "Check the authentication token validation for security holes",
    intent: "security",
    skill: "security-review",
  },
  {
    sentence: "Write a database migration to backfill the orders table",
    intent: "migration",
    skill: "database-migrations",
  },
  {
    sentence: "The list endpoint feels slow, help me profile the latency",
    intent: "performance",
    skill: "benchmark-optimization-loop",
  },
  {
    sentence: "Design a REST endpoint for the orders API contract",
    intent: "api-design",
    skill: "api-design",
  },
  {
    sentence: "Add a Dockerfile and compose file for the container build",
    intent: "infra",
    skill: "docker-patterns",
  },
  {
    sentence: "Build a React component with Tailwind styles",
    intent: "frontend",
    skill: "frontend-patterns",
  },
  {
    sentence: "The login form fails with a stack trace when submitting",
    intent: "debug",
    skill: "agent-introspection-debugging",
  },
  {
    sentence: "Everything is done, double check that the feature works",
    intent: "verify-completion",
    skill: "verification-loop",
  },
  {
    sentence: "Refactor the payment module to extract a smaller helper",
    intent: "refactor",
    skill: "change-impact",
  },
  {
    sentence: "Plan the approach for the new billing architecture",
    intent: "plan",
    skill: "blueprint",
  },
  {
    sentence: "Look up the documentation for the Stripe webhook API",
    intent: "docs",
    skill: "documentation-lookup",
  },
  {
    sentence: "Deploy the release to production with a canary rollout",
    intent: "release",
    skill: "deployment-patterns",
  },
  {
    sentence: "Please review this PR for merge",
    intent: "review",
    skill: "delivery-gate",
  },
  {
    sentence: "Research the available caching libraries and compare them",
    intent: "research",
    skill: "deep-research",
  },
  {
    sentence: "This repo is unfamiliar to me, walk me through the code",
    intent: "onboarding",
    skill: "codebase-onboarding",
  },
  {
    sentence: "Implement a retry helper for the queue",
    intent: "implement",
    skill: "tdd-workflow",
  },
]

/**
 * The 8 neutral prompts Oracle used to prove the router hijacks ordinary
 * requests (M1). They are frozen VERBATIM: never rewrite, re-tailor or drop
 * one to make a pattern fit. Every one of them must stay unrouted (AC6).
 */
const FROZEN_NEUTRAL_PROMPTS: readonly string[] = [
  "refactor the dependency injection container",
  "the token budget is getting tight, what should I do",
  "explain how the auth middleware works",
  "add a migration note to the changelog",
  "resolve the merge conflicts in this branch",
  "the build fails on windows",
  "what approach did we take last time",
  "rename the variable",
]

/**
 * Prompts that already routed before the re-anchor, taken verbatim from the
 * pre-re-baseline case tables (router cases, the QA probe cases and the hook
 * unit pin). Recall is measured against this history, not against prompts
 * authored alongside the new patterns.
 */
const HISTORICAL_POSITIVE_PROMPTS: readonly IntentCase[] = [
  ...ENGLISH_CASES,
  { sentence: "implementa una función para validar el correo", intent: "implement", skill: "tdd-workflow" },
  { sentence: "necesito una migración del esquema de base de datos", intent: "migration", skill: "database-migrations" },
  { sentence: "ya terminé, verifica que funciona", intent: "verify-completion", skill: "verification-loop" },
  { sentence: "implementa un endpoint de login", intent: "api-design", skill: "api-design" },
  { sentence: "necesito migrar el esquema de usuarios", intent: "migration", skill: "database-migrations" },
  { sentence: "Can you walk me through the codebase structure?", intent: "onboarding", skill: "codebase-onboarding" },
  { sentence: "implement a login with auth token validation", intent: "security", skill: "security-review" },
  { sentence: "implement a rate limiter for the API", intent: "implement", skill: "tdd-workflow" },
  { sentence: "implement a new feature: add a rate limiter", intent: "implement", skill: "tdd-workflow" },
  { sentence: "I'm done, everything works", intent: "verify-completion", skill: "verification-loop" },
  { sentence: "add auth token validation, check for injection", intent: "security", skill: "security-review" },
]

/**
 * Recall floor measured at the re-baseline: 27 of 27 historical positives
 * still route. A later tightening that drops a historical prompt must lower
 * this constant on purpose, with the retired prompt recorded below, never by
 * silently losing it from the fixture.
 */
const MIN_HISTORICAL_RECALL = HISTORICAL_POSITIVE_PROMPTS.length

/**
 * Expectations retired by the re-anchor, recorded explicitly so the case
 * table does not lose history silently. Each row is a trigger that used to
 * route: the frozen neutral that exposed it, and the anchored replacement.
 * The positive prompts themselves all survived (see the recall fixture).
 */
const RETIRED_TRIGGERS: readonly { trigger: string; neutral: string; replacement: string }[] = [
  {
    trigger: "bare `injection`",
    neutral: "refactor the dependency injection container",
    replacement: "security verb + object (`check for injection`)",
  },
  {
    trigger: "bare `token` / `secret`",
    neutral: "the token budget is getting tight, what should I do",
    replacement: "`token validation|rotation|storage|handling|review`",
  },
  {
    trigger: "bare `auth` / `authentication`",
    neutral: "explain how the auth middleware works",
    replacement: "security verb + auth object (`validate the auth token`)",
  },
  {
    trigger: "bare `migration`",
    neutral: "add a migration note to the changelog",
    replacement: "`<verb> a database migration` (notes/docs excluded)",
  },
  {
    trigger: "bare `merge`",
    neutral: "resolve the merge conflicts in this branch",
    replacement: "`merge this pr|branch|request`, `review this pr`",
  },
  {
    trigger: "bare `fails?` / `error`",
    neutral: "the build fails on windows",
    replacement: "`stack trace`, `reproduce the bug`, `crash on`",
  },
  {
    trigger: "bare `approach`",
    neutral: "what approach did we take last time",
    replacement: "`plan the approach|architecture`, `roadmap`",
  },
  {
    trigger: "bare `rename` / `refactor`",
    neutral: "rename the variable",
    replacement: "`change impact`, `blast radius`, `refactor the <module>`",
  },
  {
    trigger: "bare `container`",
    neutral: "refactor the dependency injection container",
    replacement: "`dockerfile`, `compose file`, `container image`",
  },
]

describe("routeEccIntent", () => {
  describe("english intents", () => {
    for (const testCase of ENGLISH_CASES) {
      it(`routes ${testCase.intent} requests to ${testCase.skill}`, () => {
        // given
        const allowedSkills = allSkills()

        // when
        const route = requireRoute(testCase.sentence, allowedSkills)

        // then
        expect(route.intent).toBe(testCase.intent)
        expect(route.skill).toBe(testCase.skill)
        expect(testCase.sentence.toLowerCase()).toContain(route.matched.toLowerCase())
      })
    }
  })

  describe("spanish intents", () => {
    it("routes an implementation request to tdd-workflow", () => {
      // given
      const allowedSkills = allSkills()

      // when
      const route = requireRoute("implementa una función para validar el correo", allowedSkills)

      // then
      expect(route.skill).toBe("tdd-workflow")
    })

    it("routes a schema migration request to database-migrations", () => {
      // given
      const allowedSkills = allSkills()

      // when
      const route = requireRoute("necesito una migración del esquema de base de datos", allowedSkills)

      // then
      expect(route.skill).toBe("database-migrations")
    })

    it("routes a completion claim to verification-loop", () => {
      // given
      const allowedSkills = allSkills()

      // when
      const route = requireRoute("ya terminé, verifica que funciona", allowedSkills)

      // then
      expect(route.skill).toBe("verification-loop")
    })

    it("keeps api-design ahead of implement for endpoint work", () => {
      // given
      const allowedSkills = allSkills()

      // when
      const route = requireRoute("implementa un endpoint de login", allowedSkills)

      // then
      expect(route.skill).toBe("api-design")
    })
  })

  describe("frozen neutral corpus (AC6)", () => {
    it("keeps the corpus frozen at the 8 Oracle prompts", () => {
      // then
      expect(FROZEN_NEUTRAL_PROMPTS).toHaveLength(8)
      expect(new Set(FROZEN_NEUTRAL_PROMPTS).size).toBe(8)
      for (const prompt of FROZEN_NEUTRAL_PROMPTS) {
        expect(prompt.trim().length).toBeGreaterThan(0)
      }
    })

    for (const prompt of FROZEN_NEUTRAL_PROMPTS) {
      it(`routes "${prompt}" to no skill`, () => {
        // given
        const allowedSkills = allSkills()

        // when
        const route = routeEccIntent(prompt, allowedSkills)

        // then
        expect(route).toBeNull()
      })
    }
  })

  describe("historical recall", () => {
    it("still routes every prompt that routed before the re-anchor", () => {
      // given
      const allowedSkills = allSkills()

      // when
      const routed = HISTORICAL_POSITIVE_PROMPTS.filter(
        (testCase) => routeEccIntent(testCase.sentence, allowedSkills)?.skill === testCase.skill,
      )

      // then
      expect(routed).toHaveLength(MIN_HISTORICAL_RECALL)
    })

    for (const testCase of HISTORICAL_POSITIVE_PROMPTS) {
      it(`keeps routing "${testCase.sentence}" to ${testCase.skill}`, () => {
        // given
        const allowedSkills = allSkills()

        // when
        const route = routeEccIntent(testCase.sentence, allowedSkills)

        // then
        expect(route?.skill).toBe(testCase.skill)
      })
    }
  })

  describe("coverage", () => {
    it("reaches every routed skill through at least one positive prompt", () => {
      // given
      const allowedSkills = allSkills()
      const reachable = new Set(
        HISTORICAL_POSITIVE_PROMPTS.map(
          (testCase) => routeEccIntent(testCase.sentence, allowedSkills)?.skill,
        ).filter((skill): skill is string => typeof skill === "string"),
      )

      // when
      const unreachable = ECC_INTENT_PATTERNS.map((pattern) => pattern.skill).filter(
        (skill) => !reachable.has(skill),
      )

      // then
      expect(ECC_INTENT_PATTERNS).toHaveLength(16)
      expect(unreachable).toEqual([])
    })
  })

  describe("retired expectations", () => {
    it("records each retired trigger against the neutral that retired it", () => {
      // given
      const neutrals = new Set(FROZEN_NEUTRAL_PROMPTS)

      // then
      expect(RETIRED_TRIGGERS.length).toBeGreaterThanOrEqual(8)
      for (const retired of RETIRED_TRIGGERS) {
        expect(neutrals.has(retired.neutral)).toBe(true)
        expect(retired.replacement.length).toBeGreaterThan(0)
      }
    })
  })

  describe("priority", () => {
    it("routes auth work to security-review even when the request says implement", () => {
      // given
      const sentence = "implement a login with auth token validation"
      const allowedSkills = allSkills()

      // when
      const route = requireRoute(sentence, allowedSkills)

      // then
      expect(route.intent).toBe("security")
      expect(route.skill).toBe("security-review")
    })

    it("falls through to a lower-priority intent when the higher skill is not allowed", () => {
      // given
      const sentence = "implement a login with auth token validation"
      const allowedSkills = new Set([...allSkills()].filter((skill) => skill !== "security-review"))

      // when
      const route = requireRoute(sentence, allowedSkills)

      // then
      expect(route.skill).toBe("tdd-workflow")
      expect(route.intent).toBe("implement")
    })

    it("returns null when no skill is allowed", () => {
      // given
      const allowedSkills = new Set<string>()

      // when
      const route = routeEccIntent("implement a login with auth token validation", allowedSkills)

      // then
      expect(route).toBeNull()
    })
  })

  describe("no route", () => {
    it("returns null for text with no intent signal", () => {
      // given
      const allowedSkills = allSkills()

      // when
      const route = routeEccIntent("what is the weather today", allowedSkills)

      // then
      expect(route).toBeNull()
    })

    it("returns null for empty text", () => {
      // when
      const route = routeEccIntent("", allSkills())

      // then
      expect(route).toBeNull()
    })

    it("returns null for whitespace-only text", () => {
      // when
      const route = routeEccIntent("   \n\t ", allSkills())

      // then
      expect(route).toBeNull()
    })
  })
})

describe("ecc route directive", () => {
  it("emits the exact marker line the qa harness parses", () => {
    // given
    const route: EccRoute = { intent: "security", skill: "security-review", matched: "auth" }

    // when
    const directive = formatEccRouteDirective(route)

    // then
    expect(directive).toBe(
      `<!-- ${ECC_ROUTE_MARKER} intent=security skill=security-review -->\n` +
        "ECC intent routing: this request matches intent `security`. " +
        "Load the skill `security-review` with the `skill` tool before proceeding.",
    )
  })

  it("round trips a routed intent and skill", () => {
    // given
    const route = requireRoute("Implement a retry helper for the queue")

    // when
    const parsed = parseEccRouteDirective(formatEccRouteDirective(route))

    // then
    expect(parsed?.intent).toBe(route.intent)
    expect(parsed?.skill).toBe(route.skill)
  })

  it("parses the marker out of surrounding message text", () => {
    // given
    const route = requireRoute("necesito una migración del esquema de base de datos")
    const message = `[Context]\n${formatEccRouteDirective(route)}\n\nuser text follows`

    // when
    const parsed = parseEccRouteDirective(message)

    // then
    expect(parsed).toEqual({ intent: route.intent, skill: route.skill, matched: "" })
  })

  it("returns null when no marker is present", () => {
    // when
    const parsed = parseEccRouteDirective("no marker here")

    // then
    expect(parsed).toBeNull()
  })
})

describe("ecc intent router micro-fixes", () => {
  it("routes a migrar request to database-migrations", () => {
    // given
    const allowedSkills = allSkills()

    // when
    const route = requireRoute("necesito migrar el esquema de usuarios", allowedSkills)

    // then
    expect(route.intent).toBe("migration")
    expect(route.skill).toBe("database-migrations")
  })

  it("routes walk me through the codebase to codebase-onboarding", () => {
    // given
    const allowedSkills = allSkills()

    // when
    const route = requireRoute("Can you walk me through the codebase structure?", allowedSkills)

    // then
    expect(route.intent).toBe("onboarding")
    expect(route.skill).toBe("codebase-onboarding")
  })
})
