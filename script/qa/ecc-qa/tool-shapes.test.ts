import { describe, expect, test } from "bun:test"
import { advertisedToolNames, collectToolResults, planForFlavor } from "./tool-shapes.mjs"

describe("collectToolResults", () => {
  describe("#given a v1 message part", () => {
    test("#when the tool succeeded #then its output is collected", () => {
      // given
      const messages = [
        {
          parts: [
            { tool: "skill", state: { status: "completed", output: "SKILL BODY", input: { name: "verification-loop" } } },
          ],
        },
      ]

      // when
      const results = collectToolResults(messages)

      // then
      expect(results).toEqual([
        { tool: "skill", output: "SKILL BODY", status: "completed", input: { name: "verification-loop" } },
      ])
    })
  })

  describe("#given a v2 message content tool item", () => {
    test("#when the host rejected the call #then the nested error message is collected", () => {
      // given: the exact shape a 2.2.5 host returned for a write with the wrong key
      const messages = [
        {
          type: "assistant",
          content: [
            {
              type: "tool",
              id: "call_0_write",
              name: "write",
              executed: false,
              state: {
                status: "error",
                input: { filePath: "SCRATCH.md", content: "scratch note\n" },
                error: {
                  type: "tool.execution",
                  message: 'Invalid arguments for tool "write":\n- path: Missing key',
                },
              },
            },
          ],
        },
      ]

      // when
      const results = collectToolResults(messages)

      // then
      expect(results).toHaveLength(1)
      expect(results[0]?.tool).toBe("write")
      expect(results[0]?.status).toBe("error")
      expect(results[0]?.output).toContain("path: Missing key")
      expect(results[0]?.input).toEqual({ filePath: "SCRATCH.md", content: "scratch note\n" })
    })

    test("#when the host reports the result as content parts #then the text is the output", () => {
      // given: the shape a 2.2.5 host returned for a successful write
      const messages = [
        {
          content: [
            {
              type: "tool",
              name: "write",
              executed: false,
              state: {
                status: "completed",
                input: { path: "SCRATCH.md", content: "scratch note\n" },
                content: [{ type: "text", text: "Created file successfully: SCRATCH.md" }],
              },
            },
          ],
        },
      ]

      // when
      const results = collectToolResults(messages)

      // then
      expect(results).toHaveLength(1)
      expect(results[0]?.tool).toBe("write")
      expect(results[0]?.output).toBe("Created file successfully: SCRATCH.md")
    })

    test("#when the tool completed #then its output is collected", () => {
      // given
      const messages = [
        { content: [{ type: "tool", name: "bash", state: { status: "completed", output: "blocked by guard" } }] },
      ]

      // when
      const results = collectToolResults(messages)

      // then
      expect(results).toEqual([{ tool: "bash", output: "blocked by guard", status: "completed", input: undefined }])
    })
  })

  describe("#given a payload with no tool activity", () => {
    test("#when it is walked #then nothing is collected", () => {
      // given
      const messages = [{ type: "assistant", content: [{ type: "text", text: "QA_TURN_COMPLETE" }] }]

      // when
      const results = collectToolResults(messages)

      // then
      expect(results).toEqual([])
    })
  })
})

describe("planForFlavor", () => {
  const plan = {
    steps: [
      { kind: "tool", name: "write", args: { filePath: "SCRATCH.md", content: "x\n" } },
      { kind: "tool", name: "bash", args: { command: "rm -rf /tmp/ecc-qa-probe" } },
      { kind: "complete" },
    ],
  }

  describe("#given a v2 host", () => {
    test("#when the plan is translated #then write takes path and everything else is untouched", () => {
      // when
      const translated = planForFlavor(plan, "v2")

      // then
      expect(translated?.steps[0]?.args).toEqual({ path: "SCRATCH.md", content: "x\n" })
      expect(translated?.steps[1]).toEqual(plan.steps[1])
      expect(translated?.steps[2]).toEqual(plan.steps[2])
    })

    test("#when the plan is translated #then the authored plan is not mutated", () => {
      // when
      planForFlavor(plan, "v2")

      // then
      expect(plan.steps[0]?.args).toEqual({ filePath: "SCRATCH.md", content: "x\n" })
    })
  })

  describe("#given a v1 host", () => {
    test("#when the plan is translated #then it is returned as authored", () => {
      // when
      const translated = planForFlavor(plan, "v1")

      // then
      expect(translated).toBe(plan)
    })
  })

  describe("#given no plan", () => {
    test("#when it is translated #then it stays null", () => {
      expect(planForFlavor(null, "v2")).toBeNull()
    })
  })
})

describe("advertisedToolNames", () => {
  describe("#given recorded request bodies", () => {
    test("#when both function and flat tool shapes appear #then every name is returned sorted and deduplicated", () => {
      // given
      const bodies = [
        JSON.stringify({ tools: [{ type: "function", function: { name: "write" } }, { name: "bash" }] }),
        JSON.stringify({ tools: [{ type: "function", function: { name: "write" } }] }),
        "not json",
        JSON.stringify({ messages: [] }),
      ]

      // when
      const names = advertisedToolNames(bodies)

      // then
      expect(names).toEqual(["bash", "write"])
    })

    test("#when the model received no tools at all #then the list is empty", () => {
      // given
      const bodies = [JSON.stringify({ messages: [{ role: "user", content: "hi" }] })]

      // when
      const names = advertisedToolNames(bodies)

      // then
      expect(names).toEqual([])
    })
  })
})
