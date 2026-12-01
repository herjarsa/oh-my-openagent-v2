export type FakeLlmRoute = {
  found: boolean
  intent: string | null
  skill: string | null
}

export function readRoute(
  messages: readonly { role?: string; content?: unknown }[],
  raw: string,
): FakeLlmRoute
