import { execFileSync } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { userInfo } from "node:os"
import { dirname, join, resolve, win32 } from "node:path"

import { detectPluginConfigFile } from "./jsonc-parser"
import { CONFIG_BASENAME, LEGACY_CONFIG_BASENAME } from "./plugin-identity"

const worktreePathCache = new Map<string, string | undefined>()

interface AncestorWalkBoundary {
  readonly directory: string
  readonly includeDirectory: boolean
}

let accountHomeDirectoryOverride: string | undefined
let hasAccountHomeDirectoryOverride = false

export function _setAccountHomeDirectoryForTesting(directory?: string): void {
  accountHomeDirectoryOverride = directory
  hasAccountHomeDirectoryOverride = directory !== undefined
}

function normalizePath(path: string): string {
  const resolvedPath = process.platform !== "win32" && win32.isAbsolute(path) ? path : resolve(path)
  if (!existsSync(resolvedPath)) {
    return resolvedPath
  }

  try {
    return realpathSync.native(resolvedPath)
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error
    }
    try {
      return realpathSync(resolvedPath)
    } catch (fallbackError) {
      if (!(fallbackError instanceof Error)) {
        throw fallbackError
      }
      return resolvedPath
    }
  }
}

function pathKey(path: string): string {
  const normalized = path.replace(/\\/g, "/")
  return process.platform === "win32" ? normalized.toLowerCase() : normalized
}

function findAccountHomeDirectory(): string | undefined {
  if (hasAccountHomeDirectoryOverride) {
    return accountHomeDirectoryOverride
  }

  const homeDrive = process.env.HOMEDRIVE
  const homePath = process.env.HOMEPATH
  if (process.platform === "win32" && homeDrive && homePath) {
    return `${homeDrive}${homePath}`
  }

  try {
    const homeDirectory = userInfo().homedir
    return homeDirectory.length > 0 ? homeDirectory : undefined
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error
    }
    return undefined
  }
}

function resolveAncestorWalkBoundary(
  startDirectory: string,
  stopDirectory?: string,
): AncestorWalkBoundary | undefined {
  if (stopDirectory) {
    return { directory: stopDirectory, includeDirectory: true }
  }

  const worktreePath = detectWorktreePath(startDirectory)
  if (worktreePath) {
    return { directory: worktreePath, includeDirectory: true }
  }

  const accountHomeDirectory = findAccountHomeDirectory()
  if (!accountHomeDirectory) {
    return undefined
  }

  return { directory: accountHomeDirectory, includeDirectory: false }
}

function findAncestorDirectories(
  startDirectory: string,
  targetPaths: ReadonlyArray<ReadonlyArray<string>>,
  boundary: AncestorWalkBoundary | undefined,
): string[] {
  const directories: string[] = []
  const seen = new Set<string>()
  let currentDirectory = normalizePath(startDirectory)
  const boundaryDirectoryKey = boundary ? pathKey(normalizePath(boundary.directory)) : undefined

  while (true) {
    const currentDirectoryKey = pathKey(currentDirectory)
    if (boundaryDirectoryKey === currentDirectoryKey && boundary?.includeDirectory === false) {
      return directories
    }

    for (const targetPath of targetPaths) {
      const candidateDirectory = join(currentDirectory, ...targetPath)
      if (!existsSync(candidateDirectory)) {
        continue
      }

      const normalizedCandidateDirectory = normalizePath(candidateDirectory)
      const candidateDirectoryKey = pathKey(normalizedCandidateDirectory)
      if (seen.has(candidateDirectoryKey)) {
        continue
      }

      seen.add(candidateDirectoryKey)
      directories.push(normalizedCandidateDirectory)
    }

    if (boundaryDirectoryKey === currentDirectoryKey) {
      return directories
    }

    const parentDirectory = dirname(currentDirectory)
    if (parentDirectory === currentDirectory) {
      return directories
    }

    currentDirectory = normalizePath(parentDirectory)
  }
}

export function clearWorktreeCache(): void {
  worktreePathCache.clear()
}

export function detectWorktreePath(directory: string): string | undefined {
  const resolvedDirectory = resolve(directory)
  const cacheKey = pathKey(normalizePath(resolvedDirectory))
  if (worktreePathCache.has(cacheKey)) {
    return worktreePathCache.get(cacheKey)
  }

  try {
    const worktreePath = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: resolvedDirectory,
      encoding: "utf-8",
      timeout: 5000,
      stdio: ["pipe", "pipe", "pipe"],
    }).trim()
    const normalizedWorktreePath = normalizePath(worktreePath)

    worktreePathCache.set(cacheKey, normalizedWorktreePath)
    return normalizedWorktreePath
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error
    }
    worktreePathCache.set(cacheKey, undefined)
    return undefined
  }
}

export function findProjectClaudeSkillDirs(startDirectory: string, stopDirectory?: string): string[] {
  return findAncestorDirectories(
    startDirectory,
    [[".claude", "skills"]],
    resolveAncestorWalkBoundary(startDirectory, stopDirectory),
  )
}

export function findProjectAgentsSkillDirs(startDirectory: string, stopDirectory?: string): string[] {
  return findAncestorDirectories(
    startDirectory,
    [[".agents", "skills"]],
    resolveAncestorWalkBoundary(startDirectory, stopDirectory),
  )
}

export function findProjectOpencodeSkillDirs(startDirectory: string, stopDirectory?: string): string[] {
  return findAncestorDirectories(
    startDirectory,
    [
      [".opencode", "skills"],
      [".opencode", "skill"],
    ],
    resolveAncestorWalkBoundary(startDirectory, stopDirectory),
  )
}

export function findProjectOpencodeCommandDirs(startDirectory: string, stopDirectory?: string): string[] {
  return findAncestorDirectories(
    startDirectory,
    [
      [".opencode", "commands"],
      [".opencode", "command"],
    ],
    resolveAncestorWalkBoundary(startDirectory, stopDirectory),
  )
}

export function findProjectOpencodePluginConfigFiles(
  startDirectory: string,
  stopDirectory?: string,
): string[] {
  const paths: string[] = []
  const seen = new Set<string>()
  let currentDirectory = normalizePath(startDirectory)
  const boundary = resolveAncestorWalkBoundary(startDirectory, stopDirectory)
  const boundaryDirectoryKey = boundary ? pathKey(normalizePath(boundary.directory)) : undefined

  while (true) {
    const currentDirectoryKey = pathKey(currentDirectory)
    if (boundaryDirectoryKey === currentDirectoryKey && boundary?.includeDirectory === false) {
      return paths
    }

    const opencodeDirectory = join(currentDirectory, ".opencode")
    if (existsSync(opencodeDirectory)) {
      const detected = detectPluginConfigFile(opencodeDirectory, {
        basenames: [CONFIG_BASENAME],
        legacyBasenames: [LEGACY_CONFIG_BASENAME],
      })
      if (detected.format !== "none") {
        const detectedPathKey = pathKey(detected.path)
        if (!seen.has(detectedPathKey)) {
          seen.add(detectedPathKey)
          paths.push(detected.path)
        }
      }
    }

    if (boundaryDirectoryKey === currentDirectoryKey) {
      return paths
    }

    const parentDirectory = dirname(currentDirectory)
    if (parentDirectory === currentDirectory) {
      return paths
    }

    currentDirectory = normalizePath(parentDirectory)
  }
}
