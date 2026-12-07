import { afterEach, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { collectEccAgentDrafts } from "./ecc-agents"

const created: string[] = []

function pack(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), "ecc-agents-pack-"))
  created.push(directory)
  for (const [name, body] of Object.entries(files)) writeFileSync(join(directory, name), body)
  return directory
}

function definition(name: string, extra = ""): string {
  return ["---", `name: ${name}`, `description: ${name} description`, extra, "---", "", `Prompt for ${name}.`, ""].join("\n")
}

afterEach(() => {
  for (const directory of created.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe("collectEccAgentDrafts", () => {
  describe("#given a pack with markdown definitions", () => {
    test("#when collected #then every agent becomes a draft id'd by its name", () => {
      // given
      const directory = pack({
        "a11y-architect.md": definition("a11y-architect"),
        "build-error-resolver.md": definition("build-error-resolver"),
        "readme.txt": "not an agent",
      })

      // when
      const result = collectEccAgentDrafts({ directory, disabledAgents: [] })

      // then
      expect(result.discovered).toBe(2)
      expect(result.drafts.map((entry) => entry.id).sort()).toEqual(["a11y-architect", "build-error-resolver"])
      expect(result.skipped).toEqual([])
    })

    test("#when collected #then the prompt becomes the agent system text and the scope is preserved", () => {
      // given
      const directory = pack({ "reviewer.md": definition("reviewer", "mode: primary") })

      // when
      const [entry] = collectEccAgentDrafts({ directory, disabledAgents: [] }).drafts

      // then
      expect(entry?.draft.system).toBe("Prompt for reviewer.")
      expect(entry?.draft.mode).toBe("primary")
      expect(entry?.draft.description).toContain("reviewer description")
    })
  })

  describe("#given a disabled agent", () => {
    test("#when collected #then it is skipped and reported, not registered", () => {
      // given
      const directory = pack({
        "keep.md": definition("keep"),
        "drop.md": definition("drop"),
      })

      // when
      const result = collectEccAgentDrafts({ directory, disabledAgents: ["drop"] })

      // then
      expect(result.drafts.map((entry) => entry.id)).toEqual(["keep"])
      expect(result.skipped).toEqual(["drop"])
    })
  })

  describe("#given ECC is off or the pack is absent", () => {
    test("#when the directory is undefined #then nothing is collected", () => {
      // when
      const result = collectEccAgentDrafts({ directory: undefined, disabledAgents: [] })

      // then
      expect(result).toEqual({ discovered: 0, drafts: [], skipped: [] })
    })

    test("#when the directory does not exist #then nothing is collected", () => {
      // when
      const result = collectEccAgentDrafts({ directory: join(tmpdir(), "ecc-pack-that-is-not-there"), disabledAgents: [] })

      // then
      expect(result).toEqual({ discovered: 0, drafts: [], skipped: [] })
    })

    test("#when the directory holds no markdown #then nothing is collected", () => {
      // given
      const directory = pack({ "notes.txt": "nothing here" })

      // when
      const result = collectEccAgentDrafts({ directory, disabledAgents: [] })

      // then
      expect(result).toEqual({ discovered: 0, drafts: [], skipped: [] })
    })
  })
})
