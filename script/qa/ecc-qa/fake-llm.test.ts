import { describe, expect, test } from "bun:test"

process.env.FAKE_NO_LISTEN = "1"
const { readRoute } = await import("./fake-llm.mjs")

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
