// The V1 tool view a v2 host owes its own hooks.
//
// Every guard in this plugin was written against the V1 tool surface: it hooks
// `bash` and reads `filePath` off a write. A v2 host names the same tools
// differently — `shell` instead of `bash`, and `path` instead of `filePath` — so
// a bridged V1 hook that receives the v2 event verbatim never matches its own
// tool and stays silent. That silence reads exactly like a guard that failed to
// register, which is why this belongs in one named place with its own test.

/** v2 tool name to the v1 name the hooks were written against. */
export const V2_TO_V1_TOOL_NAME: Readonly<Record<string, string>> = {
  shell: "bash",
}

/** v2 argument key to the v1 key a hook reads, per tool. */
export const V2_TO_V1_ARGUMENT_KEY: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  write: { path: "filePath" },
  edit: { path: "filePath" },
}

export type V1ToolView = {
  /** The tool name a V1 hook expects. */
  tool: string
  /** The arguments with the v1 keys a V1 hook reads, v2 keys kept as they are. */
  input: Record<string, unknown>
}

/**
 * Presents a v2 tool call to a V1 hook. Unknown tools and unknown arguments pass
 * through untouched so a hook that already speaks v2 keeps working.
 */
export function v1ToolView(tool: string, input: unknown): V1ToolView {
  const v1Tool = V2_TO_V1_TOOL_NAME[tool] ?? tool
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { tool: v1Tool, input: {} }
  }
  const source = input as Record<string, unknown>
  const renames = V2_TO_V1_ARGUMENT_KEY[tool]
  if (renames === undefined) return { tool: v1Tool, input: source }

  const mapped: Record<string, unknown> = { ...source }
  for (const [v2Key, v1Key] of Object.entries(renames)) {
    if (mapped[v1Key] === undefined && mapped[v2Key] !== undefined) mapped[v1Key] = mapped[v2Key]
  }
  return { tool: v1Tool, input: mapped }
}
