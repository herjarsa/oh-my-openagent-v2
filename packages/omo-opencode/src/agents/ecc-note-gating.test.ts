/**
 * Which agents render the ECC usage guide, proven by giving each agent ECC input
 * and then withholding it:
 *
 * - Render (7): sisyphus, hephaestus, atlas, prometheus, momus, oracle, sisyphus-junior.
 *   The static-note agents gate on `eccEnabled`; sisyphus, atlas and hephaestus gate
 *   on ECC-flagged `availableSkills`.
 * - Do not render (4): librarian, explore, multimodal-looker, metis - their factories
 *   take no ECC input at all.
 */
import { describe, expect, it } from "bun:test"

import { createAtlasAgent } from "./atlas/agent"
import type { AvailableSkill } from "./dynamic-agent-prompt-types"
import { createExploreAgent } from "./explore"
import { createHephaestusAgent } from "./hephaestus/agent"
import { createLibrarianAgent } from "./librarian"
import { createMetisAgent } from "./metis"
import { createMomusAgent } from "./momus"
import { createMultimodalLookerAgent } from "./multimodal-looker"
import { createOracleAgent } from "./oracle"
import { getPrometheusPrompt } from "./prometheus/system-prompt"
import { createSisyphusAgent } from "./sisyphus"
import { createSisyphusJuniorAgentWithOverrides } from "./sisyphus-junior/agent"

const MODEL = "anthropic/claude-sonnet-4-5"
const HEPHAESTUS_MODEL = "openai/gpt-5.4"
const ECC_NOTE_MARKER = "### ECC Skill Usage"

function eccSkill(name: string): AvailableSkill {
  return { name, description: "d", location: "plugin", ecc: true }
}

function plainSkill(name: string): AvailableSkill {
  return { name, description: "d", location: "plugin" }
}

function eccSkills(...names: string[]): AvailableSkill[] {
  return names.map(eccSkill)
}

function plainSkills(...names: string[]): AvailableSkill[] {
  return names.map(plainSkill)
}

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

  describe("createSisyphusAgent", () => {
    it("keeps the ECC note when ECC-flagged skills are available", () => {
      const prompt = createSisyphusAgent(
        MODEL,
        undefined,
        undefined,
        eccSkills("tdd-workflow", "verification-loop"),
      ).prompt
      expect(prompt).toContain(ECC_NOTE_MARKER)
    })

    it("drops the ECC note when the available skills carry no ECC flag", () => {
      const prompt = createSisyphusAgent(
        MODEL,
        undefined,
        undefined,
        plainSkills("tdd-workflow", "verification-loop"),
      ).prompt
      expect(prompt).not.toContain(ECC_NOTE_MARKER)
    })
  })

  describe("createAtlasAgent", () => {
    it("keeps the ECC note when ECC-flagged skills are available", () => {
      const prompt = createAtlasAgent({
        model: MODEL,
        availableSkills: eccSkills("verification-loop", "delivery-gate"),
      }).prompt
      expect(prompt).toContain(ECC_NOTE_MARKER)
    })

    it("drops the ECC note when the available skills carry no ECC flag", () => {
      const prompt = createAtlasAgent({
        model: MODEL,
        availableSkills: plainSkills("verification-loop", "delivery-gate"),
      }).prompt
      expect(prompt).not.toContain(ECC_NOTE_MARKER)
    })
  })

  describe("createHephaestusAgent", () => {
    it("keeps the ECC note when ECC-flagged skills are available", () => {
      const prompt = createHephaestusAgent(
        HEPHAESTUS_MODEL,
        undefined,
        undefined,
        eccSkills("tdd-workflow", "verification-loop"),
      ).prompt
      expect(prompt).toContain(ECC_NOTE_MARKER)
    })

    it("drops the ECC note when the available skills carry no ECC flag", () => {
      const prompt = createHephaestusAgent(
        HEPHAESTUS_MODEL,
        undefined,
        undefined,
        plainSkills("tdd-workflow", "verification-loop"),
      ).prompt
      expect(prompt).not.toContain(ECC_NOTE_MARKER)
    })
  })

  describe("createLibrarianAgent", () => {
    it("never renders the ECC note, because the factory takes no ECC input", () => {
      const prompt = createLibrarianAgent(MODEL).prompt
      expect(prompt).not.toContain(ECC_NOTE_MARKER)
      expect(createLibrarianAgent(MODEL).prompt).toBe(prompt)
    })
  })

  describe("createExploreAgent", () => {
    it("never renders the ECC note, because the factory takes no ECC input", () => {
      const prompt = createExploreAgent(MODEL).prompt
      expect(prompt).not.toContain(ECC_NOTE_MARKER)
      expect(createExploreAgent(MODEL).prompt).toBe(prompt)
    })
  })

  describe("createMultimodalLookerAgent", () => {
    it("never renders the ECC note, because the factory takes no ECC input", () => {
      const prompt = createMultimodalLookerAgent(MODEL).prompt
      expect(prompt).not.toContain(ECC_NOTE_MARKER)
      expect(createMultimodalLookerAgent(MODEL).prompt).toBe(prompt)
    })
  })

  describe("createMetisAgent", () => {
    it("never renders the ECC note, because the factory takes no ECC input", () => {
      const prompt = createMetisAgent(MODEL).prompt
      expect(prompt).not.toContain(ECC_NOTE_MARKER)
      expect(createMetisAgent(MODEL).prompt).toBe(prompt)
    })
  })
})
