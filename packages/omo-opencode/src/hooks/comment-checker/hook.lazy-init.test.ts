import { describe, expect, it, mock, afterAll } from "bun:test"
import { createRequire } from "node:module"

const startPendingCallCleanup = mock(() => {})
const initializeCommentCheckerCli = mock(() => {})

mock.module("./cli-runner", () => ({
  initializeCommentCheckerCli,
  getCommentCheckerCliPathPromise: () => Promise.resolve("/tmp/fake-comment-checker"),
  isCliPathUsable: () => true,
  processWithCli: async () => {},
  processApplyPatchEditsWithCli: async () => {},
}))

// Spread the real module so this file-scoped mock never leaks a partial shape
// into other test files sharing the process module registry; only the cleanup
// starter stays mocked (that is what this file asserts on).
const requireFromHere = createRequire(import.meta.url)
const realPendingCalls = requireFromHere("./pending-calls")
mock.module("./pending-calls", () => ({
  ...realPendingCalls,
  startPendingCallCleanup,
}))

afterAll(() => {
  mock.restore()
})

const { createCommentCheckerHooks } = await import("./hook")

describe("comment-checker lazy initialization", () => {
  it("initializes CLI and cleanup on first tool hook call only", async () => {
    // given
    const hooks = createCommentCheckerHooks()
    const beforeHook = hooks["tool.execute.before"]
    const input = { tool: "write", sessionID: "ses_test", callID: "call_test" }
    const output = { args: { filePath: "src/a.ts" } }

    // when
    expect(startPendingCallCleanup).toHaveBeenCalledTimes(0)
    expect(initializeCommentCheckerCli).toHaveBeenCalledTimes(0)

    // then
    await beforeHook(input, output)
    expect(startPendingCallCleanup).toHaveBeenCalledTimes(1)
    expect(initializeCommentCheckerCli).toHaveBeenCalledTimes(1)

    // when
    await beforeHook(input, output)

    // then
    expect(startPendingCallCleanup).toHaveBeenCalledTimes(1)
    expect(initializeCommentCheckerCli).toHaveBeenCalledTimes(1)
  })
})
