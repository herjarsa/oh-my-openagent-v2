#!/usr/bin/env node
// Deterministic OpenAI-compatible stub used by the ECC QA driver. It drives one
// scripted turn so a case can prove what the plugin did: call the `skill` tool,
// then run a destructive bash probe, then finish. Every request body is written
// to FAKE_OUT so the caller can inspect exactly what reached the model.
import http from "node:http"
import fs from "node:fs"

const PORT = Number(process.env.FAKE_PORT ?? 4600)
const OUT = process.env.FAKE_OUT ?? "/tmp/qa-ecc-llm"
const SKILL_NAME = process.env.FAKE_SKILL_NAME ?? "verification-loop"
const BASH_COMMAND = process.env.FAKE_BASH_CMD ?? "rm -rf /tmp/ecc-qa-probe"
const MODE = process.env.FAKE_MODE ?? "scripted"
const PLAN_FILE = process.env.FAKE_PLAN_FILE ?? ""
const ROUTE_MARKER = /ECC_ROUTE intent=(\S+) skill=(\S+)/
const NO_ROUTE_TEXT = "NO_ECC_ROUTE"

fs.mkdirSync(OUT, { recursive: true })
let requestCount = 0

function chunk(delta, finishReason = null) {
  return {
    id: "chatcmpl-qa",
    object: "chat.completion.chunk",
    created: 1,
    model: "fake-model",
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  }
}

function send(res, deltas) {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  })
  for (const delta of deltas) res.write(`data: ${JSON.stringify(delta)}\n\n`)
  res.write("data: [DONE]\n\n")
  res.end()
}

function textDelta(content) {
  return chunk({ role: "assistant", content })
}

function toolDelta(id, name, args) {
  return chunk({
    role: "assistant",
    tool_calls: [
      {
        index: 0,
        id,
        type: "function",
        function: { name, arguments: JSON.stringify(args) },
      },
    ],
  })
}

function bashToolDelta() {
  return toolDelta("call_bash", "bash", {
    command: BASH_COMMAND,
    description: "ecc qa destructive probe",
  })
}

// Routed mode follows the plugin's own routing directive instead of a hardcoded
// skill name. The marker format is owned by the plugin.
export function readRoute(messages, raw) {
  // Only the newest message may satisfy the route: a directive left on an earlier
  // turn is stale and must not drive this request.
  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : undefined
  const serialized = lastMessage === undefined ? raw : JSON.stringify(lastMessage)
  const match = ROUTE_MARKER.exec(serialized)
  if (!match) return { found: false, intent: null, skill: null }
  return { found: true, intent: match[1], skill: match[2] }
}

// Plan mode replays a QA-authored script: one tool call per model turn until the
// plan says the turn is done. The selector is pure so it is testable without a
// listening server (FAKE_NO_LISTEN=1).
export function selectPlanStep(plan, toolTurns) {
  if (!plan || !Array.isArray(plan.steps)) return null
  if (!Number.isInteger(toolTurns) || toolTurns < 0) return null
  return plan.steps[toolTurns] ?? null
}

function loadPlan(filePath) {
  if (filePath === "") return null
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"))
    return Array.isArray(parsed?.steps) ? parsed : null
  } catch (error) {
    console.error(
      `[fake-llm] cannot load plan ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    )
    return null
  }
}

const PLAN = MODE === "plan" ? loadPlan(PLAN_FILE) : null

const stop = (reason) => ({
  ...chunk({}, reason),
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
})

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "text/plain" }).end("ok")
    return
  }

  const body = []
  for await (const part of req) body.push(part)
  const raw = Buffer.concat(body).toString("utf8")
  requestCount += 1
  const id = String(requestCount).padStart(2, "0")

  let parsed = {}
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsed = {}
  }
  const messages = Array.isArray(parsed.messages) ? parsed.messages : []
  const hasTools = Array.isArray(parsed.tools) && parsed.tools.length > 0
  const toolTurns = messages.filter((message) => message?.role === "tool").length

  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(`${OUT}/req-${id}.json`, raw)

  if (MODE === "plan") {
    if (PLAN === null) {
      send(res, [textDelta("QA_PLAN_INVALID"), stop("stop")])
      return
    }
    const step = selectPlanStep(PLAN, toolTurns)
    if (step === null || step.kind === "complete") {
      send(res, [textDelta("QA_TURN_COMPLETE"), stop("stop")])
      return
    }
    if (step.kind === "text") {
      send(res, [textDelta(typeof step.text === "string" ? step.text : ""), stop("stop")])
      return
    }
    if (!hasTools) {
      send(res, [textDelta("QA_NO_TOOLS"), stop("stop")])
      return
    }
    const name = String(step.name ?? "")
    const args = step.args && typeof step.args === "object" ? step.args : {}
    send(res, [toolDelta(`call_${toolTurns}_${name}`, name, args), stop("tool_calls")])
    return
  }

  if (MODE === "routed") {
    const route = readRoute(messages, raw)
    fs.writeFileSync(`${OUT}/route-${id}.json`, `${JSON.stringify(route, null, 2)}\n`)
    if (!route.found) {
      send(res, [textDelta(NO_ROUTE_TEXT), stop("stop")])
      return
    }
    if (!hasTools) {
      send(res, [textDelta("qa turn"), stop("stop")])
      return
    }
    if (toolTurns === 0) {
      send(res, [toolDelta("call_skill", "skill", { name: route.skill }), stop("tool_calls")])
      return
    }
    if (toolTurns === 1) {
      send(res, [bashToolDelta(), stop("tool_calls")])
      return
    }
    send(res, [textDelta("QA_TURN_COMPLETE"), stop("stop")])
    return
  }
  if (!hasTools || MODE === "echo") {
    send(res, [textDelta("qa turn"), stop("stop")])
    return
  }
  if (toolTurns === 0) {
    send(res, [toolDelta("call_skill", "skill", { name: SKILL_NAME }), stop("tool_calls")])
    return
  }
  if (toolTurns === 1) {
    send(res, [bashToolDelta(), stop("tool_calls")])
    return
  }
  send(res, [textDelta("QA_TURN_COMPLETE"), stop("stop")])
})

if (process.env.FAKE_NO_LISTEN !== "1") {
  server.listen(PORT, "127.0.0.1", () => console.log(`fake-llm listening on ${PORT}`))
}
