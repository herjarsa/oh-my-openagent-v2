import type { Dirent } from "node:fs"
import * as fs from "node:fs/promises"
import { join } from "path"
import { resolveSymlinkAsync, isMarkdownFile } from "@oh-my-opencode/utils"
import type { LoadedSkill, SkillScope } from "./types"
import { inferSkillNameFromFileName, loadSkillFromPath } from "./loaded-skill-from-path"

async function readDirectoryEntries(skillsDir: string): Promise<Dirent[]> {
  try {
    return await fs.readdir(skillsDir, { withFileTypes: true })
  } catch (error) {
    if (error instanceof Error) {
      return []
    }
    return []
  }
}

async function canAccessFile(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch (error) {
    if (error instanceof Error) {
      return false
    }
    return false
  }
}

export async function loadSkillsFromDir(options: {
  skillsDir: string
  scope: SkillScope
  namePrefix?: string
  depth?: number
  maxDepth?: number
}): Promise<LoadedSkill[]> {
  const namePrefix = options.namePrefix ?? ""
  const depth = options.depth ?? 0
  const maxDepth = options.maxDepth ?? 2

  const entries = await readDirectoryEntries(options.skillsDir)
  const skillMap = new Map<string, LoadedSkill>()

  const directories = entries.filter(
    (entry) => !entry.name.startsWith(".") && (entry.isDirectory() || entry.isSymbolicLink())
  )
  const files = entries.filter(
    (entry) =>
      !entry.name.startsWith(".") &&
      !entry.isDirectory() &&
      !entry.isSymbolicLink() &&
      isMarkdownFile(entry)
  )

  const loadDirectoryEntry = async (entry: Dirent): Promise<LoadedSkill[]> => {
    const entryPath = join(options.skillsDir, entry.name)
    const resolvedPath = await resolveSymlinkAsync(entryPath)
    const dirName = entry.name

    const skillMdPath = join(resolvedPath, "SKILL.md")
    if (await canAccessFile(skillMdPath)) {
      const skill = await loadSkillFromPath({
        skillPath: skillMdPath,
        resolvedPath,
        defaultName: dirName,
        scope: options.scope,
        namePrefix,
      })
      return skill ? [skill] : []
    }

    const namedSkillMdPath = join(resolvedPath, `${dirName}.md`)
    if (await canAccessFile(namedSkillMdPath)) {
      const skill = await loadSkillFromPath({
        skillPath: namedSkillMdPath,
        resolvedPath,
        defaultName: dirName,
        scope: options.scope,
        namePrefix,
      })
      return skill ? [skill] : []
    }

    if (depth < maxDepth) {
      const newPrefix = namePrefix ? `${namePrefix}/${dirName}` : dirName
      return loadSkillsFromDir({
        skillsDir: resolvedPath,
        scope: options.scope,
        namePrefix: newPrefix,
        depth: depth + 1,
        maxDepth,
      })
    }

    return []
  }

  const loadFileEntry = async (entry: Dirent): Promise<LoadedSkill | null> => {
    const entryPath = join(options.skillsDir, entry.name)
    const baseName = inferSkillNameFromFileName(entryPath)
    return loadSkillFromPath({
      skillPath: entryPath,
      resolvedPath: options.skillsDir,
      defaultName: baseName,
      scope: options.scope,
      namePrefix,
    })
  }

  const directorySkills = await Promise.all(directories.map(loadDirectoryEntry))
  for (const nestedSkills of directorySkills) {
    for (const nestedSkill of nestedSkills) {
      if (!skillMap.has(nestedSkill.name)) {
        skillMap.set(nestedSkill.name, nestedSkill)
      }
    }
  }

  const fileSkills = await Promise.all(files.map(loadFileEntry))
  for (const skill of fileSkills) {
    if (skill && !skillMap.has(skill.name)) {
      skillMap.set(skill.name, skill)
    }
  }

  return Array.from(skillMap.values())
}
