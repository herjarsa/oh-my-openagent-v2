export type FakeLlmRoute = {
  found: boolean
  intent: string | null
  skill: string | null
}

export function readRoute(
  messages: readonly { role?: string; content?: unknown }[],
  raw: string,
): FakeLlmRoute

export type FakeLlmPlanStep = {
  kind: string
  name?: string
  args?: Record<string, unknown>
}

/**
 * Mirrors `selectPlanStep` in `fake-llm.mjs`. The plan comes from a
 * QA-authored JSON file, so it arrives untyped and the selector validates at
 * runtime (`null` for a missing/non-array `steps` or an out-of-range turn) —
 * hence `unknown` on the way in.
 */
export function selectPlanStep(plan: unknown, toolTurns: number): FakeLlmPlanStep | null
