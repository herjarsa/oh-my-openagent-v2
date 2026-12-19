import { DirtyRepoError } from "./errors"
import { describeDirtyMarkdownEncodingIssues, parsePorcelainPath } from "./porcelain"

function pathMatchesAllowed(path: string, allowed: string): boolean {
  return path === allowed || path.startsWith(`${allowed}/`) || allowed.startsWith(path.endsWith("/") ? path : `${path}/`)
}

export function porcelainTouchesPaths(porcelain: string, paths: readonly string[]): boolean {
  return porcelain.split(/\r?\n/).filter(Boolean).some((line) => {
    if (line.length < 4) return false
    const rawPath = line.slice(3)
    const path = (rawPath.includes(" -> ") ? (rawPath.split(" -> ").pop() ?? rawPath) : rawPath).replace(/^"|"$/g, "")
    return paths.some((allowed) => pathMatchesAllowed(path, allowed))
  })
}

export async function assertNoUnrelatedChanges(
  dir: string,
  paths: readonly string[],
  status: () => Promise<string>,
): Promise<void> {
  const porcelain = await status()
  const unrelated = porcelain.split(/\r?\n/).filter(Boolean).filter((line) => {
    const path = parsePorcelainPath(line)
    return path !== null && !paths.some((allowed) => pathMatchesAllowed(path, allowed))
  })
  if (unrelated.length === 0) return
  const listing = `${unrelated.join("\n")}\n`
  throw new DirtyRepoError(listing, describeDirtyMarkdownEncodingIssues(dir, listing))
}
