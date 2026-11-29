import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  _setAccountHomeDirectoryForTesting,
  clearWorktreeCache,
  findProjectAgentsSkillDirs,
  findProjectClaudeSkillDirs,
} from "./project-discovery-dirs"

let testRoot: string
let accountHome: string

function canonicalPath(path: string): string {
  return realpathSync.native(path)
}

describe("project-discovery-dirs account home boundary", () => {
  beforeEach(() => {
    testRoot = mkdtempSync(join(tmpdir(), "project-discovery-home-"))
    accountHome = join(testRoot, "home")
    mkdirSync(accountHome, { recursive: true })
    _setAccountHomeDirectoryForTesting(accountHome)
    clearWorktreeCache()
  })

  afterEach(() => {
    _setAccountHomeDirectoryForTesting(undefined)
    clearWorktreeCache()
    rmSync(testRoot, { recursive: true, force: true })
  })

  it("#given a cwd inside the account home with no repository #when finding project skills #then the account home skills are not treated as project skills", () => {
    const child = join(accountHome, "work", "app")
    mkdirSync(join(accountHome, ".claude", "skills"), { recursive: true })
    mkdirSync(join(accountHome, ".agents", "skills"), { recursive: true })
    mkdirSync(child, { recursive: true })

    expect(findProjectClaudeSkillDirs(child)).toEqual([])
    expect(findProjectAgentsSkillDirs(child)).toEqual([])
  })

  it("#given a cwd equal to the account home #when finding project skills #then nothing above the account home is scanned", () => {
    mkdirSync(join(accountHome, ".claude", "skills"), { recursive: true })

    expect(findProjectClaudeSkillDirs(accountHome)).toEqual([])
  })

  it("#given a non-repository project nested under the account home #when finding project skills #then the project directories are found and the walk stops at the account home", () => {
    const project = join(accountHome, "work", "project")
    const child = join(project, "packages", "app")
    mkdirSync(join(project, ".claude", "skills"), { recursive: true })
    mkdirSync(join(project, ".agents", "skills"), { recursive: true })
    mkdirSync(join(accountHome, ".claude", "skills"), { recursive: true })
    mkdirSync(child, { recursive: true })

    expect(findProjectClaudeSkillDirs(child)).toEqual([canonicalPath(join(project, ".claude", "skills"))])
    expect(findProjectAgentsSkillDirs(child)).toEqual([canonicalPath(join(project, ".agents", "skills"))])
  })

  it("#given a repository nested under the account home #when finding project skills #then the walk stops at the repository root", () => {
    const repository = join(accountHome, "work", "repository")
    const child = join(repository, "packages", "app")
    mkdirSync(join(repository, ".claude", "skills"), { recursive: true })
    mkdirSync(join(accountHome, ".claude", "skills"), { recursive: true })
    mkdirSync(child, { recursive: true })
    execFileSync("git", ["init", "--quiet", repository], { stdio: ["pipe", "pipe", "pipe"] })

    expect(findProjectClaudeSkillDirs(child)).toEqual([
      canonicalPath(join(repository, ".claude", "skills")),
    ])
  })
})
