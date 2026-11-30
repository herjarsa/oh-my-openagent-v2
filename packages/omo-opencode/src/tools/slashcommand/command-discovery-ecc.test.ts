import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { discoverCommandsSync } from "./command-discovery"

describe("ECC command gating by ecc_profiles", () => {
  let projectDir = ""

  beforeEach(() => {
    projectDir = mkdtempSync(join(tmpdir(), "omo-ecc-command-gate-"))
  })

  afterEach(() => {
    rmSync(projectDir, { recursive: true, force: true })
  })

  it("#given no ecc_profiles #when discovering commands #then vendored ECC commands load", () => {
    // given no ECC configuration at all
    // when
    const commands = discoverCommandsSync(projectDir)

    // then the core default keeps the vendored command set
    const names = commands.map((command) => command.name)
    expect(names).toContain("code-review")
    expect(names).toContain("checkpoint")
  })

  it("#given an explicit empty ecc_profiles #when discovering commands #then no ECC command loads", () => {
    // given ECC explicitly disabled
    // when
    const commands = discoverCommandsSync(projectDir, { eccProfiles: [] })

    // then not a single vendored ECC command survives
    expect(commands.some((command) => command.path?.includes("ecc-commands"))).toBe(false)
    const names = commands.map((command) => command.name)
    expect(names).not.toContain("code-review")
    expect(names).not.toContain("checkpoint")
  })

  it("#given an unknown ecc profile #when discovering commands #then no ECC command loads", () => {
    // given a misspelled profile name
    // when
    const commands = discoverCommandsSync(projectDir, { eccProfiles: ["does-not-exist"] })

    // then the typo behaves like an empty list
    expect(commands.some((command) => command.path?.includes("ecc-commands"))).toBe(false)
    const names = commands.map((command) => command.name)
    expect(names).not.toContain("code-review")
    expect(names).not.toContain("checkpoint")
  })

  it("#given a named ecc profile #when discovering commands #then ECC commands stay available", () => {
    // given the default profile spelled out
    // when
    const names = discoverCommandsSync(projectDir, { eccProfiles: ["core"] }).map(
      (command) => command.name,
    )

    // then
    expect(names).toContain("code-review")
  })
})
