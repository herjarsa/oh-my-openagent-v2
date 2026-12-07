// Shapes that differ between the two hosts this driver supports.
//
// v1 (the pinned 1.17.7 image) reports tool activity on message `parts` as
// `{ tool, state: { output, error } }`, and its `write` tool takes `filePath`.
// v2 (a 2.2.5 host) reports it on message `content` as
// `{ type: "tool", name, state: { status, error: { message }, input } }`, and its
// `write` tool takes `path` — a call carrying `filePath` is rejected with
// "Invalid arguments for tool \"write\": - path: Missing key", which is a QA
// harness bug that reads exactly like the guard never fired.
//
// Keeping the two dialects here (instead of inline in the driver) lets the
// translation be tested without booting a host.

/**
 * v1 core tools that took the file argument as `filePath` and v2 tools that take
 * `path`. Only entries proven against a live host belong here.
 */
export const V2_TOOL_ARGUMENT_RENAMES = {
  // Proven on @opencode/cli@2.2.5: the host rejected { filePath } with
  // "- path: Missing key" and accepted { path }.
  write: { filePath: "path" },
  // Same host rename, same evidence: the config-protection silent variant shows
  // the edit never applied because the host rejected the v1 argument name.
  edit: { filePath: "path" },
}

function toolNameOf(value) {
  if (typeof value.tool === "string") return value.tool
  // v2 content item: { type: "tool", name: "write", ... }
  if (value.type === "tool" && typeof value.name === "string") return value.name
  return undefined
}

function outputOf(value) {
  const state = value.state
  // v2 reports a successful tool as content parts, not a single output string.
  if (Array.isArray(state?.content)) {
    const text = state.content
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .filter((part) => part.length > 0)
      .join("\n")
    if (text.length > 0) return text
  }
  if (typeof state?.output === "string") return state.output
  if (typeof state?.error === "string") return state.error
  // v2 error is an object: { type: "tool.execution", message: "..." }
  if (typeof state?.error?.message === "string") return state.error.message
  if (typeof value.output === "string") return value.output
  return undefined
}

function inputOf(value) {
  const raw = value.state?.input ?? value.input
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined
  return raw
}

/**
 * Walks any host payload and collects every tool activity, in encounter order.
 * Tolerates both message dialects and ignores everything that is not one.
 */
export function collectToolResults(value, collected = []) {
  if (Array.isArray(value)) {
    for (const entry of value) collectToolResults(entry, collected)
    return collected
  }
  if (value === null || typeof value !== "object") return collected
  const tool = toolNameOf(value)
  const output = outputOf(value)
  if (tool !== undefined && output !== undefined) {
    const status =
      typeof value.state?.status === "string"
        ? value.state.status
        : typeof value.status === "string"
          ? value.status
          : undefined
    collected.push({ tool, output, status, input: inputOf(value) })
  }
  for (const entry of Object.values(value)) collectToolResults(entry, collected)
  return collected
}

/**
 * Rewrites the authored plan into the host's argument dialect. Plans stay written
 * once, in the v1 names the cases were authored with; a v2 host gets the renames
 * it actually accepts. Unknown steps and tools pass through untouched.
 */
export function planForFlavor(plan, flavor) {
  if (!plan) return null
  if (flavor !== "v2") return plan
  return {
    ...plan,
    steps: plan.steps.map((step) => {
      if (step.kind !== "tool" || step.name === undefined || step.args === undefined) return step
      const renames = V2_TOOL_ARGUMENT_RENAMES[step.name]
      if (renames === undefined) return step
      const args = {}
      for (const [key, val] of Object.entries(step.args)) args[renames[key] ?? key] = val
      return { ...step, args }
    }),
  }
}

/**
 * Every tool name the host advertised to the model, read back from the request
 * bodies the fake provider recorded. An empty list means the turn could never
 * call anything, which is a different failure from "the tool ran and said no".
 */
export function advertisedToolNames(requestBodies) {
  const names = new Set()
  for (const body of requestBodies) {
    let parsed
    try {
      parsed = JSON.parse(body)
    } catch {
      continue
    }
    const tools = parsed?.tools
    if (!Array.isArray(tools)) continue
    for (const tool of tools) {
      const name = typeof tool?.function?.name === "string" ? tool.function.name : tool?.name
      if (typeof name === "string" && name.length > 0) names.add(name)
    }
  }
  return [...names].sort()
}
