import { describe, expect, test } from "bun:test"

process.env.FAKE_NO_LISTEN = "1"
const { readRoute, selectPlanStep } = await import("./fake-llm.mjs")

type FakeMessage = { role: string; content: string }

const ROUTE_TEXT =
  "<!-- ECC_ROUTE intent=implement skill=tdd-workflow -->\nECC intent routing: this request matches intent `implement`."
const STALE_TEXT =
  "<!-- ECC_ROUTE intent=security skill=security-review -->\nECC intent routing: this request matches intent `security`."

describe("ecc qa fake-llm readRoute", () => {
  test("#given a directive only in an older message #when the route is read #then no route is found", () => {
    // given
    const messages: FakeMessage[] = [
      { role: "user", content: "implement a rate limiter" },
      { role: "user", content: STALE_TEXT },
      { role: "assistant", content: "working on it" },
      { role: "user", content: "the build fails on windows" },
    ]

    // when
    const route = readRoute(messages, JSON.stringify({ messages }))

    // then
    expect(route).toEqual({ found: false, intent: null, skill: null })
  })

  test("#given the directive in the newest message #when the route is read #then that directive wins", () => {
    // given
    const messages: FakeMessage[] = [
      { role: "user", content: STALE_TEXT },
      { role: "assistant", content: "working on it" },
      { role: "user", content: `${ROUTE_TEXT}\n\nimplement a rate limiter for the API` },
    ]

    // when
    const route = readRoute(messages, JSON.stringify({ messages }))

    // then
    expect(route).toEqual({ found: true, intent: "implement", skill: "tdd-workflow" })
  })
})

const PLAN = {
  steps: [
    { kind: "tool", name: "bash", args: { command: "git commit -m probe" } },
    { kind: "tool", name: "edit", args: { filePath: "biome.json" } },
    { kind: "complete" },
  ],
}

describe("ecc qa fake-llm selectPlanStep", () => {
  test("#given a plan with two tool steps #when the first turn is selected #then step zero is returned", () => {
    // given
    // (PLAN above)

    // when
    const step = selectPlanStep(PLAN, 0)

    // then
    expect(step).toBe(PLAN.steps[0])
  })

  test("#given a plan with two tool steps #when the third turn is selected #then the complete step is returned", () => {
    // given
    // (PLAN above)

    // when
    const step = selectPlanStep(PLAN, 2)

    // then
    expect(step).toEqual({ kind: "complete" })
  })

  test("#given a plan without steps #when a turn is selected #then null is returned", () => {
    // given
    const planWithoutSteps: Record<string, unknown> = {}

    // when
    const step = selectPlanStep(planWithoutSteps, 0)

    // then
    expect(step).toBeNull()
  })
})
