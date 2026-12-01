import { describe, expect, test } from "bun:test"

import {
  DEFAULT_ECC_PROFILES,
  ECC_PROFILES,
  discoverEccSkills,
  eccRulesRootPath,
  isEccEnabled,
  resolveEccProfiles,
} from "./loader"

describe("resolveEccProfiles", () => {
  test("defaults to core when not configured", () => {
    // given no configured profiles
    // when
    const resolved = resolveEccProfiles(undefined)

    // then the agent sees the curated set without any config
    expect(resolved).toEqual(["core"])
    expect(DEFAULT_ECC_PROFILES).toEqual(["core"])
  })

  test("respects explicit configuration including off", () => {
    // given
    // when then an explicit empty array disables ECC entirely
    expect(resolveEccProfiles([])).toEqual([])
    // and explicit profiles pass through untouched
    expect(resolveEccProfiles(["all"])).toEqual(["all"])
    expect(resolveEccProfiles(["core", "all"])).toEqual(["core", "all"])
  })

  test("drops unknown profile names so a typo behaves like an empty list", () => {
    // given a misspelled profile name
    // when
    const resolved = resolveEccProfiles(["does-not-exist"])

    // then nothing is left to enable
    expect(resolved).toEqual([])
  })

  test("keeps known profiles and drops unknown ones", () => {
    // given a mix of a real profile and a typo
    // when
    const resolved = resolveEccProfiles(["does-not-exist", "core"])

    // then only the known profile survives
    expect(resolved).toEqual(["core"])
  })
})

describe("isEccEnabled", () => {
  test("is on by default and off only for an explicit empty list", () => {
    // given no configuration
    // when then the core default keeps ECC on
    expect(isEccEnabled(undefined)).toBe(true)
    expect(isEccEnabled(["core"])).toBe(true)
    expect(isEccEnabled(["all"])).toBe(true)
    // and an explicit empty array turns the whole surface off
    expect(isEccEnabled([])).toBe(false)
    // and so does a profile list with only unknown names
    expect(isEccEnabled(["does-not-exist"])).toBe(false)
  })
})

describe("discoverEccSkills default", () => {
  test("loads the core set without configuration", async () => {
    // given no profiles configured
    // when
    const skills = await discoverEccSkills(undefined)

    // then the core profile resolves to its curated names
    const names = skills.map((skill) => skill.name).sort()
    expect(names).toEqual([...(ECC_PROFILES["core"] ?? [])].sort())
    expect(skills.length).toBeGreaterThan(0)
  }, { timeout: 30_000 })

  test("loads nothing when explicitly disabled", async () => {
    // given an explicit empty profile list
    // when
    const skills = await discoverEccSkills([])

    // then
    expect(skills).toEqual([])
  })

  test("loads nothing for an unknown profile name", async () => {
    // given a misspelled profile name
    // when
    const skills = await discoverEccSkills(["does-not-exist"])

    // then the typo contributes no skills, exactly like an empty list
    expect(skills).toEqual([])
  })
})
describe("eccRulesRootPath", () => {
  test("resolves the vendored ECC rules root when present", () => {
    // given the vendored packages/shared-skills/ecc-rules tree
    // when
    const root = eccRulesRootPath()

    // then
    expect(root).toBeDefined()
    expect(root as string).toMatch(/ecc-rules$/)
  })
})
