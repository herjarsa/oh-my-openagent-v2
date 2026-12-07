import { describe, expect, test } from "bun:test"
import { v1ToolView } from "./tool-view"

describe("v1ToolView", () => {
  describe("#given a v2 shell call", () => {
    test("#when presented to a v1 hook #then it is the bash tool with its command intact", () => {
      // given
      const input = { command: "git commit -m x", description: "commit" }

      // when
      const view = v1ToolView("shell", input)

      // then
      expect(view.tool).toBe("bash")
      expect(view.input).toEqual(input)
    })
  })

  describe("#given a v2 write call", () => {
    test("#when presented to a v1 hook #then filePath is readable alongside path", () => {
      // given
      const input = { path: "SCRATCH.md", content: "note\n" }

      // when
      const view = v1ToolView("write", input)

      // then
      expect(view.tool).toBe("write")
      expect(view.input["filePath"]).toBe("SCRATCH.md")
      expect(view.input["path"]).toBe("SCRATCH.md")
      expect(view.input["content"]).toBe("note\n")
    })

    test("#when the call already carries filePath #then the existing value wins", () => {
      // given
      const input = { path: "ignored.md", filePath: "kept.md" }

      // when
      const view = v1ToolView("write", input)

      // then
      expect(view.input["filePath"]).toBe("kept.md")
    })
  })

  describe("#given a tool the bridge does not rename", () => {
    test("#when presented to a v1 hook #then name and arguments pass through", () => {
      // given
      const input = { query: "x" }

      // when
      const view = v1ToolView("websearch", input)

      // then
      expect(view.tool).toBe("websearch")
      expect(view.input).toEqual(input)
    })
  })

  describe("#given a call with no usable arguments", () => {
    test("#when presented to a v1 hook #then the input is an empty object", () => {
      expect(v1ToolView("write", undefined).input).toEqual({})
      expect(v1ToolView("write", null).input).toEqual({})
      expect(v1ToolView("write", ["a"]).input).toEqual({})
    })
  })
})
