export type ToolActivity = {
  tool: string
  output: string
  status?: string
  input?: Record<string, unknown>
}

export type PlanStep = {
  kind: string
  name?: string
  args?: Record<string, unknown>
  text?: string
}

export type Plan = { steps: PlanStep[] }

export declare const V2_TOOL_ARGUMENT_RENAMES: Record<string, Record<string, string>>

export declare function collectToolResults(value: unknown, collected?: ToolActivity[]): ToolActivity[]

export declare function planForFlavor(plan: Plan | null | undefined, flavor: string): Plan | null

export declare function advertisedToolNames(requestBodies: readonly string[]): string[]
