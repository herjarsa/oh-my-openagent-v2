import { afterEach, describe, expect, test } from "bun:test"
import type { Message, Part } from "@opencode-ai/sdk"
import {
  _resetForTesting,
  subagentSessions,
} from "../../features/claude-code-session-state"
import { ECC_ROUTE_MARKER, parseEccRouteDirective } from "./directive"
import { createEccIntentRouterHook } from "./hook"

type MessageWithParts = {
  info: Message
  parts: Part[]
}

function createUserTurn(
  sessionID: string,
  text: string,
  options: { id?: string; agent?: string } = {},
): MessageWithParts {
  const messageID = options.id ?? `msg_${sessionID}`
  return {
    info: {
      id: messageID,
      sessionID,
      role: "user",
      time: { created: 1 },
      agent: options.agent ?? "sisyphus",
      model: { providerID: "test", modelID: "test" },
    },
    parts: [{
      id: `prt_${messageID}`,
      sessionID,
      messageID,
      type: "text",
      text,
    }],
  }
}

function isRoutePart(part: Part): boolean {
  if (part.type !== "text") return false
  if (part.id.startsWith("prt_ecc_route_")) return true
  return part.synthetic === true && part.text.includes(ECC_ROUTE_MARKER)
}

function routeParts(messages: MessageWithParts[]): Part[] {
  return messages.flatMap((message) => message.parts).filter(isRoutePart)
}

function routePartsIn(message: MessageWithParts): Part[] {
  return message.parts.filter(isRoutePart)
}

async function transformMessages(
  hook: ReturnType<typeof createEccIntentRouterHook>,
  messages: MessageWithParts[],
): Promise<void> {
  await hook["experimental.chat.messages.transform"]({}, { messages })
}

afterEach(() => {
  _resetForTesting()
})

describe("ecc-intent-router hook", () => {
  test("#given an implement request with tdd-workflow allowed #when messages transform runs #then a route directive part is emitted", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow", "api-design"]) })
    const messages = [createUserTurn("route-session", "implement a rate limiter for the API")]

    // when
    await transformMessages(hook, messages)

    // then
    const routed = routeParts(messages)
    expect(routed).toHaveLength(1)
    const text = routed[0]?.type === "text" ? routed[0].text : ""
    expect(text).toContain(ECC_ROUTE_MARKER)
    expect(text).toContain("tdd-workflow")
    expect(parseEccRouteDirective(text)?.skill).toBe("tdd-workflow")
  })

  test("#given the matched skill is not allowed #when messages transform runs #then no part is emitted", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["api-design"]) })
    const messages = [createUserTurn("disallowed-session", "implement a rate limiter for the API")]

    // when
    await transformMessages(hook, messages)

    // then
    expect(routeParts(messages)).toHaveLength(0)
  })

  test("#given text with no intent signal #when messages transform runs #then no part is emitted", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })
    const messages = [createUserTurn("no-intent-session", "what is the weather today")]

    // when
    await transformMessages(hook, messages)

    // then
    expect(routeParts(messages)).toHaveLength(0)
  })

  test("#given a subagent session #when messages transform runs #then no part is emitted", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })
    const sessionID = "subagent-session"
    const messages = [createUserTurn(sessionID, "implement a rate limiter for the API")]
    subagentSessions.add(sessionID)

    try {
      // when
      await transformMessages(hook, messages)

      // then
      expect(routeParts(messages)).toHaveLength(0)
    } finally {
      subagentSessions.delete(sessionID)
    }
  })

  test("#given a system directive or slash command #when messages transform runs #then no part is emitted", async () => {
    // given
    const hook = createEccIntentRouterHook({
      allowedSkills: new Set(["tdd-workflow", "delivery-gate"]),
    })
    const directiveMessages = [createUserTurn(
      "directive-session",
      "[SYSTEM DIRECTIVE: OH-MY-OPENCODE - TODO CONTINUATION]\nimplement the retry helper",
    )]
    const slashMessages = [createUserTurn("slash-session", "/review this pr for merge")]

    // when
    await transformMessages(hook, directiveMessages)
    await transformMessages(hook, slashMessages)

    // then
    expect(routeParts(directiveMessages)).toHaveLength(0)
    expect(routeParts(slashMessages)).toHaveLength(0)
  })

  test("#given the transform runs twice on the same payload #when routing fires #then exactly one part with the stable id exists", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })
    const messages = [createUserTurn("idem-session", "implement a rate limiter for the API", { id: "msg_idem" })]

    // when
    await transformMessages(hook, messages)
    await transformMessages(hook, messages)

    // then exactly one part survives the second pass, and its id comes from the shared generator
    const routed = routeParts(messages)
    expect(routed).toHaveLength(1)
    expect(routed[0]?.id).toMatch(/^prt_[0-9a-f]{8}_[0-9]{6}$/)
    expect(routed[0]?.id.startsWith("prt_ecc_route_")).toBe(false)
  })

  test("#given two routed turns #when each pass runs #then every part id is a distinct generator id", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })
    const messages: MessageWithParts[] = [
      createUserTurn("fresh-id-session", "implement a rate limiter for the API", { id: "msg_a" }),
    ]

    // when
    await transformMessages(hook, messages)
    const firstId = routeParts(messages)[0]?.id
    messages.push(
      createUserTurn("fresh-id-session", "implement a retry helper for the queue", { id: "msg_b" }),
    )
    await transformMessages(hook, messages)

    // then the id no longer encodes the message id, and no two turns share one
    const secondId = routeParts(messages)[0]?.id
    expect(typeof firstId).toBe("string")
    expect(typeof secondId).toBe("string")
    expect(secondId).not.toBe(firstId)
    expect(secondId).toBe(routePartsIn(messages[1]!)[0]?.id)
  })

  test("#given a legacy prt_ecc_route_ part on an earlier turn #when the transform runs #then it is still stripped", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })
    const messages: MessageWithParts[] = [
      createUserTurn("legacy-session", "implement a rate limiter for the API", { id: "msg_legacy_1" }),
      createUserTurn("legacy-session", "implement a retry helper for the queue", { id: "msg_legacy_2" }),
    ]
    messages[0]!.parts.push({
      id: "prt_ecc_route_msg_legacy_1",
      sessionID: "legacy-session",
      messageID: "msg_legacy_1",
      type: "text",
      text: `<!-- ${ECC_ROUTE_MARKER} intent=implement skill=tdd-workflow -->
legacy marker`,
      synthetic: true,
    } as Part)

    // when
    await transformMessages(hook, messages)

    // then the legacy id shape did not survive, and only the current turn carries a marker
    expect(routePartsIn(messages[0]!)).toHaveLength(0)
    expect(routePartsIn(messages[1]!)).toHaveLength(1)
  })

  test("#given three routed turns in one transcript #when each pass runs #then the marker lives only in the newest message", async () => {
    // given
    const hook = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })
    const messages: MessageWithParts[] = [
      createUserTurn("lifecycle-session", "implement a rate limiter for the API", { id: "msg_turn_1" }),
    ]

    // when the first turn is transformed and a second user turn arrives
    await transformMessages(hook, messages)
    messages.push(
      createUserTurn("lifecycle-session", "implement a retry helper for the queue", { id: "msg_turn_2" }),
    )
    await transformMessages(hook, messages)

    // then the stale marker was stripped from turn 1 and only turn 2 carries one
    expect(routePartsIn(messages[0]!)).toHaveLength(0)
    expect(routePartsIn(messages[1]!)).toHaveLength(1)
    expect(routeParts(messages)).toHaveLength(1)

    // when a third turn arrives and the transcript is transformed again
    messages.push(
      createUserTurn("lifecycle-session", "implement a caching layer for the API", { id: "msg_turn_3" }),
    )
    await transformMessages(hook, messages)

    // then AC8 holds for the whole transcript: marker in the last message only
    expect(routePartsIn(messages[0]!)).toHaveLength(0)
    expect(routePartsIn(messages[1]!)).toHaveLength(0)
    expect(routePartsIn(messages[2]!)).toHaveLength(1)
    expect(routeParts(messages)).toHaveLength(1)
    expect(routeParts(messages)[0]?.messageID).toBe("msg_turn_3")
  })
})
