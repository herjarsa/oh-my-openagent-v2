import { describe, expect, it } from "bun:test"

import { createMomusAgent } from "./momus"
import { createOracleAgent } from "./oracle"
import { getPrometheusPrompt } from "./prometheus/system-prompt"
import { createSisyphusJuniorAgentWithOverrides } from "./sisyphus-junior/agent"

const MODEL = "anthropic/claude-sonnet-4-5"
const ECC_NOTE_MARKER = "### ECC Skill Usage"

describe("ECC agent note gating", () => {
  describe("createMomusAgent", () => {
    it("keeps the ECC note when ECC is enabled", () => {
      expect(createMomusAgent(MODEL, true).prompt).toContain(ECC_NOTE_MARKER)
    })

    it("drops the ECC note when the profiles disable ECC", () => {
      expect(createMomusAgent(MODEL, false).prompt).not.toContain(ECC_NOTE_MARKER)
    })
  })

  describe("createOracleAgent", () => {
    it("keeps the ECC note when ECC is enabled", () => {
      expect(createOracleAgent(MODEL, true).prompt).toContain(ECC_NOTE_MARKER)
    })

    it("drops the ECC note when the profiles disable ECC", () => {
      expect(createOracleAgent(MODEL, false).prompt).not.toContain(ECC_NOTE_MARKER)
    })
  })

  describe("getPrometheusPrompt", () => {
    it("keeps the ECC note when ECC is enabled", () => {
      expect(getPrometheusPrompt(MODEL, undefined, true)).toContain(ECC_NOTE_MARKER)
    })

    it("drops the ECC note when the profiles disable ECC", () => {
      expect(getPrometheusPrompt(MODEL, undefined, false)).not.toContain(ECC_NOTE_MARKER)
    })
  })

  describe("createSisyphusJuniorAgentWithOverrides", () => {
    it("keeps the ECC note when ECC is enabled", () => {
      expect(createSisyphusJuniorAgentWithOverrides(undefined, MODEL, false, true).prompt).toContain(
        ECC_NOTE_MARKER,
      )
    })

    it("drops the ECC note when the profiles disable ECC", () => {
      expect(
        createSisyphusJuniorAgentWithOverrides(undefined, MODEL, false, false).prompt,
      ).not.toContain(ECC_NOTE_MARKER)
    })
  })
})
