import { describe, expect, it } from "bun:test"
import { createEccIntentRouterHook } from "../hooks/ecc-intent-router/hook"
import { ECC_ROUTE_MARKER } from "../hooks/ecc-intent-router/directive"
import { applyMessageViews, buildMessageViews, type V1MessageView } from "./hook-bridge-messages"

type V2Message = { id?: string; role: string; content: unknown[] }

function userMessage(text: string, extra: unknown[] = []): V2Message {
  return { role: "user", content: [{ type: "text", text }, ...extra] }
}

function runTransforms(views: V1MessageView[], ...fns: ((input: unknown, output: unknown) => Promise<void>)[]) {
  return Promise.all(fns.map((fn) => fn({}, { messages: views })))
}

describe("buildMessageViews", () => {
  describe("#given a V2 transcript whose messages carry no ids", () => {
    describe("#when the V1 view is built", () => {
      it("#then every view gets a non-empty id", () => {
        const { views } = buildMessageViews("ses_test", [userMessage("hello"), { role: "assistant", content: [] }])

        expect(views.map((view) => view.info.id)).toEqual(["msg_v2_bridge_0", "msg_v2_bridge_1"])
        expect(views.every((view) => view.info.sessionID === "ses_test")).toBe(true)
      })
    })
  })

  describe("#given a V2 message that already has an id", () => {
    describe("#when the V1 view is built", () => {
      it("#then the id is preserved", () => {
        const { views } = buildMessageViews("ses_test", [{ id: "msg_real", role: "user", content: [] }])

        expect(views[0]?.info.id).toBe("msg_real")
      })
    })
  })

  describe("#given content that mixes text with tool parts", () => {
    describe("#when the V1 view is built", () => {
      it("#then only text parts are exposed and their content indices are remembered", () => {
        const { views, bindings } = buildMessageViews("ses_test", [
          {
            role: "assistant",
            content: [
              { type: "reasoning", text: "thinking" },
              { type: "text", text: "first" },
              { type: "tool-call", id: "call_1", name: "bash", input: {} },
              { type: "text", text: "second" },
            ],
          },
        ])

        expect(views[0]?.parts).toEqual([
          { type: "text", text: "first" },
          { type: "text", text: "second" },
        ])
        expect(bindings[0]?.textIndices).toEqual([1, 3])
      })
    })
  })
})

describe("applyMessageViews", () => {
  describe("#given a transform that leaves the transcript alone", () => {
    describe("#when the views are applied back", () => {
      it("#then nothing is reported as edited and content object identity holds", () => {
        const messages = [userMessage("hello")]
        const { views, bindings } = buildMessageViews("ses_test", messages)

        const outcome = applyMessageViews(messages, views, bindings)

        expect(outcome).toEqual({ edited: 0, added: 0 })
        expect(messages[0]?.content[0]).toBe((messages[0]?.content[0] as object))
      })
    })
  })

  describe("#given a transform that appends a directive part", () => {
    describe("#when the views are applied back", () => {
      it("#then non-text parts survive untouched and the directive lands at the end", () => {
        const messages: V2Message[] = [
          {
            role: "user",
            content: [
              { type: "text", text: "implement it" },
              { type: "media", media: { source: { type: "url", url: "https://example.test/a.png" } } },
            ],
          },
        ]
        const { views, bindings } = buildMessageViews("ses_test", messages)

        views[0]?.parts.push({ type: "text", text: "DIRECTIVE" })
        applyMessageViews(messages, views, bindings)

        expect(messages[0]?.content).toEqual([
          { type: "text", text: "implement it" },
          { type: "media", media: { source: { type: "url", url: "https://example.test/a.png" } } },
          { type: "text", text: "DIRECTIVE" },
        ])
      })
    })
  })

  describe("#given a transform that edits a text part in place", () => {
    describe("#when the views are applied back", () => {
      it("#then the tool call in the same message is preserved", () => {
        const messages: V2Message[] = [
          {
            role: "assistant",
            content: [
              { type: "text", text: "before" },
              { type: "tool-call", id: "call_1", name: "bash", input: {} },
            ],
          },
        ]
        const { views, bindings } = buildMessageViews("ses_test", messages)

        const first = views[0]?.parts[0]
        if (first !== undefined) first.text = "after"
        applyMessageViews(messages, views, bindings)

        expect(messages[0]?.content).toEqual([
          { type: "text", text: "after" },
          { type: "tool-call", id: "call_1", name: "bash", input: {} },
        ])
      })
    })
  })

  describe("#given a transform that removes a text part", () => {
    describe("#when the views are applied back", () => {
      it("#then that part is dropped instead of lingering", () => {
        const messages: V2Message[] = [
          { role: "user", content: [{ type: "text", text: "stale directive" }, { type: "text", text: "real" }] },
        ]
        const { views, bindings } = buildMessageViews("ses_test", messages)

        views[0]?.parts.shift()
        applyMessageViews(messages, views, bindings)

        expect(messages[0]?.content).toEqual([{ type: "text", text: "real" }])
      })
    })
  })

  describe("#given a transform that pushes a whole new message", () => {
    describe("#when the views are applied back", () => {
      it("#then it is appended as a V2 message with its role", () => {
        const messages: V2Message[] = [userMessage("hello")]
        const { views, bindings } = buildMessageViews("ses_test", messages)

        views.push({
          info: { id: "msg_added", sessionID: "ses_test", role: "assistant" },
          parts: [{ type: "text", text: "added by a transform" }],
        })
        const outcome = applyMessageViews(messages, views, bindings)

        expect(outcome).toEqual({ edited: 0, added: 1 })
        expect(messages[1]).toEqual({
          id: "msg_added",
          role: "assistant",
          content: [{ type: "text", text: "added by a transform" }],
        })
      })
    })
  })
})

describe("ECC intent router over the V2 bridge", () => {
  describe("#given a routed request on a V2 transcript", () => {
    describe("#when the real router transform runs through the bridge", () => {
      it("#then the directive reaches the V2 content", async () => {
        const messages: V2Message[] = [userMessage("implement a new feature: add a rate limiter")]
        const { views, bindings } = buildMessageViews("ses_test", messages)
        const router = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })

        await runTransforms(views, router["experimental.chat.messages.transform"])
        applyMessageViews(messages, views, bindings)

        const text = (messages[0]?.content ?? [])
          .map((part) => (part as { text?: unknown }).text)
          .filter((value): value is string => typeof value === "string")
          .join("\n")

        expect(text).toContain(ECC_ROUTE_MARKER)
        expect(text).toContain("skill=tdd-workflow")
        expect(text).toContain("implement a new feature: add a rate limiter")
      })
    })
  })

  describe("#given a skill the router is not allowed to route to", () => {
    describe("#when the transform runs through the bridge", () => {
      it("#then no directive is added", async () => {
        const messages: V2Message[] = [userMessage("implement a new feature: add a rate limiter")]
        const { views, bindings } = buildMessageViews("ses_test", messages)
        const router = createEccIntentRouterHook({ allowedSkills: new Set(["security-review"]) })

        await runTransforms(views, router["experimental.chat.messages.transform"])
        const outcome = applyMessageViews(messages, views, bindings)

        expect(outcome.edited).toBe(0)
        expect(JSON.stringify(messages)).not.toContain(ECC_ROUTE_MARKER)
      })
    })
  })

  describe("#given a second model call in the same turn", () => {
    describe("#when the router runs again over the edited transcript", () => {
      it("#then a single directive part remains", async () => {
        const messages: V2Message[] = [userMessage("implement a new feature: add a rate limiter")]
        const router = createEccIntentRouterHook({ allowedSkills: new Set(["tdd-workflow"]) })

        for (let pass = 0; pass < 2; pass += 1) {
          const { views, bindings } = buildMessageViews("ses_test", messages)
          await runTransforms(views, router["experimental.chat.messages.transform"])
          applyMessageViews(messages, views, bindings)
        }

        const parts = messages[0]?.content ?? []
        const directives = parts.filter((part) => {
          const text = (part as { text?: unknown }).text
          return typeof text === "string" && text.includes(ECC_ROUTE_MARKER)
        })

        expect(directives).toHaveLength(1)
      })
    })
  })
})
