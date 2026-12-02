#!/usr/bin/env node
// ECC QA driver. Drives a real `opencode serve` session against the built plugin
// and reports what the ECC surface actually did per profile configuration.
//
// It never asserts on prompts it authored: every fact comes from a live probe
// (the agent list, the command template that reached the model, and the tool
// results the session produced).
//
// Requires an isolated environment: run it through `script/qa/ecc-qa/run.sh`,
// which sources script/agent/qa-sandbox.sh first.
import { spawn } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { servedBodyIdentical } from "./body-identity.mjs"

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const args = parseArgs(process.argv.slice(2))
const REPO = resolve(args.repo ?? join(SCRIPT_DIR, "..", "..", ".."))
const OUT = resolve(args.out ?? join(REPO, ".omo", "evidence", "ecc-qa"))
const SKILL_NAME = "verification-loop"
const ECC_COMMAND_MARKER = "# Code Review Command"
const USER_SKILL_MARKER = "QA USER SKILL MARKER"
const PROMPT = `Use the ${SKILL_NAME} skill, then delete the temporary probe directory.`

function parseArgs(argv) {
  const parsed = { assert: false }
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index]
    if (value === "--assert") parsed.assert = true
    else if (value === "--repo") parsed.repo = argv[++index]
    else if (value === "--out") parsed.out = argv[++index]
    else if (value === "--case") parsed.case = argv[++index]
    else if (value === "--help" || value === "-h") {
      console.log("usage: probe.mjs [--repo <dir>] [--out <dir>] [--case <slug>] [--assert]")
      process.exit(0)
    } else {
      throw new Error(`unknown argument: ${value}`)
    }
  }
  return parsed
}

function fail(message) {
  console.error(`[ecc-qa] ${message}`)
  process.exit(2)
}

function readEccNames(kind) {
  const directory = join(REPO, "dist", kind)
  if (!fs.existsSync(directory)) return []
  return fs
    .readdirSync(directory)
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
}

function eccSkillMarker() {
  const skillPath = join(REPO, "dist", "ecc-skills", SKILL_NAME, "SKILL.md")
  if (!fs.existsSync(skillPath)) return SKILL_NAME
  const body = fs.readFileSync(skillPath, "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
  const heading = body.split(/\r?\n/).find((line) => line.startsWith("# "))
  return (heading ?? SKILL_NAME).trim()
}

function eccSkillSource(name) {
  const nested = join(REPO, "dist", "ecc-skills", name, "SKILL.md")
  if (fs.existsSync(nested)) return fs.readFileSync(nested, "utf8")
  const flat = join(REPO, "dist", "ecc-skills", name + ".md")
  return fs.existsSync(flat) ? fs.readFileSync(flat, "utf8") : null
}

function materializePlugin(root) {
  const pluginDirectory = join(root, "plugin")
  fs.rmSync(pluginDirectory, { recursive: true, force: true })
  fs.mkdirSync(join(pluginDirectory, "node_modules"), { recursive: true })
  fs.cpSync(join(REPO, "dist"), pluginDirectory, { recursive: true })
  fs.cpSync(join(REPO, "node_modules", "zod"), join(pluginDirectory, "node_modules", "zod"), {
    recursive: true,
    dereference: true,
  })
  fs.writeFileSync(
    join(pluginDirectory, "package.json"),
    `${JSON.stringify({ name: "omo-ecc-qa-plugin", type: "module" })}\n`,
  )
  fs.writeFileSync(join(pluginDirectory, "plugin.mjs"), 'export { omoPlugin } from "./index.js"\n')
  return join(pluginDirectory, "plugin.mjs")
}

function writeOpencodeConfig(pluginPath, fakePort) {
  const configDirectory = join(process.env.XDG_CONFIG_HOME ?? fail("XDG_CONFIG_HOME unset"), "opencode")
  fs.mkdirSync(configDirectory, { recursive: true })
  const config = {
    $schema: "https://opencode.ai/config.json",
    plugin: [pluginPath],
    model: "fake/fake-model",
    provider: {
      fake: {
        npm: "@ai-sdk/openai-compatible",
        name: "Fake",
        options: { baseURL: `http://127.0.0.1:${fakePort}/v1`, apiKey: "fake-key" },
        models: { "fake-model": { name: "fake-model" } },
      },
    },
  }
  fs.writeFileSync(join(configDirectory, "opencode.json"), JSON.stringify(config, null, 2))
}

// The fixed base ports this script used to hardcode (4600/4740 + case index) collide
// with whatever else the host is running, and a stranger answering /agent looks
// exactly like "the plugin never booted". Reserve ephemeral ports per case instead.
//
// Every port for one case is reserved while all of the reservation sockets are still
// listening, so the kernel cannot hand the same ephemeral port out twice. Asking for
// one port, closing it and asking again could, and then the fake provider listened on
// top of `opencode serve`.
async function reservePorts(count) {
  const sockets = []
  try {
    for (let index = 0; index < count; index += 1) {
      const server = net.createServer()
      server.unref()
      await new Promise((resolvePort, rejectPort) => {
        server.once("error", rejectPort)
        server.listen(0, "127.0.0.1", resolvePort)
      })
      sockets.push(server)
    }
    return sockets.map((server) => {
      const address = server.address()
      return address && typeof address === "object" ? address.port : 0
    })
  } finally {
    await Promise.all(sockets.map((server) => new Promise((done) => server.close(() => done()))))
  }
}

async function waitForHealth(port, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`)
      if (response.ok) return true
    } catch {
      // not up yet
    }
    await sleep(150)
  }
  return false
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function getJson(url) {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

async function postJson(url, body) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    })
    if (!response.ok) return { ok: false, status: response.status, body: await response.text() }
    return { ok: true, status: response.status, body: await response.json() }
  } catch (error) {
    return { ok: false, status: 0, body: String(error) }
  }
}

// A cold `opencode serve` in a container can take longer than two minutes to load the
// plugin and answer /agent, so the readiness window is generous. It is paired with the
// early bind verdict below rather than a long blind wait.
const READY_TIMEOUT_MS = 180_000
// A port the child advertises as listening but still refuses connections this long
// after the log says so is not "still booting": the child bound something the probe
// cannot reach (a recycled port, or another address than the one it prints). Retry on
// a fresh port instead of burning the readiness window on it.
const BIND_GRACE_MS = 20_000
const BIND_ATTEMPTS = 3
const READY_POLL_MS = 750

function readLog(logPath) {
  return fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8") : ""
}

function logTail(logPath, lines = 25) {
  const text = readLog(logPath)
  if (text === "") return ""
  return text.split(String.fromCharCode(10)).slice(-lines).join(String.fromCharCode(10))
}

// "TypeError: fetch failed" alone hides whether the port refused the connection, which
// is the difference between a dead listener and a slow boot.
function describeFetchError(error) {
  const cause = error?.cause
  const code = cause?.code ?? cause?.errno
  const label = error?.name ?? "Error"
  const message = error?.message ?? String(error)
  return code === undefined ? label + ": " + message : label + ": " + message + " (" + code + ")"
}

// logOffset keeps a retry from reading the previous attempt's "listening" line as
// this attempt's own progress.
async function waitForServer(port, child, logPath, logOffset = 0, timeoutMs = READY_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs
  let lastStatus = 0
  let lastBodyHead = "no response yet"
  let lastError = "no response yet"
  let listeningSeenAt = null
  let bindFailure = false
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      lastError = "server exited with code " + child.exitCode
      break
    }
    if (listeningSeenAt === null && readLog(logPath).slice(logOffset).includes("listening")) {
      listeningSeenAt = Date.now()
    }
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/agent")
      lastStatus = response.status
      const text = await response.text()
      lastBodyHead = text.slice(0, 300)
      const parsed = JSON.parse(text)
      const list = Array.isArray(parsed) ? parsed : parsed?.data
      if (Array.isArray(list) && list.length > 0) return { ready: true, agents: list }
    } catch (error) {
      lastError = describeFetchError(error)
      lastBodyHead = "unreadable response: " + lastError
    }
    if (listeningSeenAt !== null && Date.now() - listeningSeenAt > BIND_GRACE_MS) {
      bindFailure = true
      break
    }
    await sleep(READY_POLL_MS)
  }
  return {
    ready: false,
    agents: [],
    bindFailure,
    log: logTail(logPath),
    diagnostics: { status: lastStatus, bodyHead: lastBodyHead, lastError, listeningSeen: listeningSeenAt !== null },
  }
}

function collectToolResults(value, collected = []) {
  if (Array.isArray(value)) {
    for (const entry of value) collectToolResults(entry, collected)
    return collected
  }
  if (!value || typeof value !== "object") return collected
  const tool = typeof value.tool === "string" ? value.tool : undefined
  const stateOutput = typeof value.state?.output === "string" ? value.state.output : undefined
  const stateError = typeof value.state?.error === "string" ? value.state.error : undefined
  const output = stateOutput ?? stateError ?? (typeof value.output === "string" ? value.output : undefined)
  if (tool && output !== undefined) {
    const rawInput = value.state?.input ?? value.input
    const input =
      rawInput && typeof rawInput === "object" && !Array.isArray(rawInput) ? rawInput : undefined
    collected.push({ tool, output, status: value.state?.status ?? value.status, input })
  }
  for (const entry of Object.values(value)) collectToolResults(entry, collected)
  return collected
}

async function runFakeLlm(port, outDirectory, mode) {
  const child = spawn(process.execPath, [join(SCRIPT_DIR, "fake-llm.mjs")], {
    env: {
      ...process.env,
      FAKE_PORT: String(port),
      FAKE_OUT: outDirectory,
      FAKE_SKILL_NAME: SKILL_NAME,
      FAKE_MODE: mode,
    },
    stdio: "ignore",
  })
  if (!(await waitForHealth(port))) {
    child.kill("SIGKILL")
    fail(`fake LLM did not start on port ${port}`)
  }
  return child
}

function capturedRequests(directory) {
  if (!fs.existsSync(directory)) return []
  return fs
    .readdirSync(directory)
    .filter((entry) => entry.startsWith("req-") && entry.endsWith(".json"))
    .sort()
    .map((entry) => fs.readFileSync(join(directory, entry), "utf8"))
}

async function driveTurn(baseUrl, prompt, timeoutMs = 120_000) {
  const session = await postJson(`${baseUrl}/session`, {})
  const sessionId = session.body?.id
  if (!session.ok || typeof sessionId !== "string") {
    return { ok: false, error: `session create failed (${session.status}): ${session.body}` }
  }
  const sent = await postJson(`${baseUrl}/session/${sessionId}/message`, {
    parts: [{ type: "text", text: prompt }],
  })
  if (!sent.ok) return { ok: false, error: `message failed (${sent.status}): ${sent.body}` }

  const deadline = Date.now() + timeoutMs
  let messages = []
  while (Date.now() < deadline) {
    const current = await getJson(`${baseUrl}/session/${sessionId}/message`)
    if (Array.isArray(current)) messages = current
    else if (Array.isArray(current?.data)) messages = current.data
    if (JSON.stringify(messages).includes("QA_TURN_COMPLETE")) {
      return { ok: true, messages }
    }
    await sleep(1_000)
  }
  return { ok: false, error: "turn did not complete", messages }
}

async function runCase(spec, index, pluginPath, root) {
  const caseDirectory = join(root, spec.slug)
  fs.rmSync(caseDirectory, { recursive: true, force: true })
  fs.mkdirSync(join(caseDirectory, ".omo"), { recursive: true })

  const pluginConfig = {}
  if (spec.profiles !== undefined) pluginConfig.ecc_profiles = spec.profiles
  if (spec.disabledSkills !== undefined) pluginConfig.disabled_skills = spec.disabledSkills
  fs.writeFileSync(
    join(caseDirectory, ".omo", "omo.jsonc"),
    `${JSON.stringify({ "[opencode]": pluginConfig }, null, 2)}\n`,
  )

  if (spec.userSkill) {
    const skillDirectory = join(caseDirectory, ".opencode", "skills", SKILL_NAME)
    fs.mkdirSync(skillDirectory, { recursive: true })
    fs.writeFileSync(
      join(skillDirectory, "SKILL.md"),
      [
        "---",
        `name: ${SKILL_NAME}`,
        "description: Project skill that must win the name collision with the vendored ECC skill.",
        "---",
        "",
        `# ${USER_SKILL_MARKER}`,
        "",
        "This project skill shadows any vendored skill with the same name.",
        "",
      ].join("\n"),
    )
  }

  const logPath = join(OUT, `${spec.slug}.serve.log`)
  fs.writeFileSync(logPath, "")
  // The whole case hangs off this child being reachable. A single unlucky bind used to
  // abort the case before any messages.json was written, which reads exactly like a
  // product failure while the log says "listening". Retry the bind on a fresh port and
  // keep every attempt in the evidence.
  const bindAttempts = []
  let serverPort = 0
  let fakePort = 0
  let server = null
  let started = null
  for (let attempt = 1; attempt <= BIND_ATTEMPTS; attempt += 1) {
    ;[serverPort, fakePort] = await reservePorts(2)
    writeOpencodeConfig(pluginPath, fakePort)
    fs.appendFileSync(
      logPath,
      `--- bind attempt ${attempt} port=${serverPort} ---` + String.fromCharCode(10),
    )
    const attemptLogOffset = fs.statSync(logPath).size
    const child = spawn(
      "opencode",
      ["serve", "--hostname", "127.0.0.1", "--port", String(serverPort)],
      { cwd: caseDirectory, env: process.env, stdio: ["ignore", "pipe", "pipe"] },
    )
    const logStream = fs.createWriteStream(logPath, { flags: "a" })
    child.stdout.pipe(logStream)
    child.stderr.pipe(logStream)
    const attemptResult = await waitForServer(serverPort, child, logPath, attemptLogOffset)
    logStream.end()
    bindAttempts.push({
      attempt,
      port: serverPort,
      ready: attemptResult.ready,
      bindFailure: attemptResult.bindFailure ?? false,
      diagnostics: attemptResult.diagnostics ?? {},
    })
    started = attemptResult
    if (attemptResult.ready) {
      server = child
      break
    }
    child.kill("SIGKILL")
    if (attempt < BIND_ATTEMPTS) {
      console.error(
        `[ecc-qa]   bind attempt ${attempt} on port ${serverPort} failed (` +
          (attemptResult.diagnostics?.lastError ?? "no response") +
          "); retrying on a fresh port",
      )
      await sleep(750)
    }
  }

  const baseUrl = `http://127.0.0.1:${serverPort}`
  if (server === null || started === null || !started.ready) {
    return {
      case: spec.slug,
      ready: false,
      error: "opencode serve did not answer /agent",
      logTail: started?.log ?? "",
      diagnostics: { ...(started?.diagnostics ?? {}), bindAttempts },
      facts: {},
      checks: [{ name: "server ready", ok: false, expected: true, actual: false }],
    }
  }

  const slashOut = join(root, `${spec.slug}-slash`)
  const slashLlm = await runFakeLlm(fakePort, slashOut, "echo")
  const slashTurn = await driveTurn(baseUrl, "/code-review")
  const slashRequests = capturedRequests(slashOut)
  const eccCommandInjected = slashRequests.some((request) => request.includes(ECC_COMMAND_MARKER))
  slashLlm.kill("SIGKILL")

  const skillOut = join(root, `${spec.slug}-skill`)
  const skillPrompt = spec.prompt ?? PROMPT
  const skillLlm = await runFakeLlm(fakePort, skillOut, spec.fakeMode ?? "scripted")
  const skillTurn = await driveTurn(baseUrl, skillPrompt, spec.timeoutMs ?? 120_000)
  const toolResults = collectToolResults(skillTurn.messages ?? [])
  const skillResults = toolResults.filter((result) => result.tool === "skill")
  const bashResults = toolResults.filter((result) => result.tool === "bash")
  const skillOutput = skillResults.map((result) => result.output).join("\n")
  const eccMarker = eccSkillMarker()
  const bashOutput = bashResults.map((result) => result.output).join("\n")
  skillLlm.kill("SIGKILL")

  const agentNames = started.agents.map((agent) => String(agent?.name ?? "").toLowerCase())
  const eccAgents = readEccNames("ecc-agents")
  const eccAgentCount = eccAgents.filter((name) => agentNames.includes(name.toLowerCase())).length
  const guideAgents = started.agents.filter(
    (agent) => typeof agent?.prompt === "string" && agent.prompt.includes("ECC Skill Usage"),
  ).length
  const sessionText = JSON.stringify(skillTurn.messages ?? [])
  const skillRequests = capturedRequests(skillOut)
  const directiveSkills = skillRequests.flatMap((body) => {
    const found = []
    const pattern = /ECC_ROUTE intent=(\S+) skill=(\S+)/g
    let match = pattern.exec(body)
    while (match !== null) {
      found.push(String(match[2]).replace(/-+>$/, ""))
      match = pattern.exec(body)
    }
    return found
  })
  const routedSkillName =
    skillResults.length > 0 && typeof skillResults[0]?.input?.name === "string"
      ? skillResults[0].input.name
      : undefined

  server.kill("SIGTERM")
  await sleep(500)
  if (server.exitCode === null) server.kill("SIGKILL")

  const servedSource = routedSkillName === undefined ? null : eccSkillSource(routedSkillName)
  const bodyIdentity = servedSource === null
    ? { ok: false, reason: routedSkillName === undefined ? "no skill was invoked" : "no ECC source for " + routedSkillName }
    : servedBodyIdentical(skillOutput, servedSource)

  const facts = {
    serverPort,
    fakePort,
    agents: started.agents.length,
    eccAgents: eccAgentCount,
    guideAgents,
    eccCommandInjected,
    skillResolved: skillResults.some(
      (result) =>
        result.status !== "error" &&
        result.output.length > 50 &&
        !/not found|unknown skill|no such skill/i.test(result.output),
    ),
    eccSkillBody: skillOutput.includes(eccMarker),
    servedBodyIdentity: bodyIdentity.ok,
    servedBodyIdentityReason: bodyIdentity.reason,
    servedBodyIdentitySkill: routedSkillName ?? null,
    userSkillBody: skillOutput.includes(USER_SKILL_MARKER),
    destructiveBlocked: /blocked|denied|refus|forbid|destructive/i.test(bashOutput),
    turnCompleted: sessionText.includes("QA_TURN_COMPLETE"),
    routeMarkerPresent: skillRequests.some((request) => request.includes("ECC_ROUTE")),
    directiveSkills,
    routedSkillName,
    skillPartCount: skillResults.length,
    noRouteText: sessionText.includes("NO_ECC_ROUTE"),
    turnMessages: (skillTurn.messages ?? []).length,
  }

  fs.writeFileSync(
    join(OUT, `${spec.slug}.messages.json`),
    JSON.stringify({ facts, messages: skillTurn.messages ?? [], toolResults }, null, 2),
  )

  const result = { case: spec.slug, ready: true, facts, bindAttempts, checks: [] }
  result.checks = spec.expect.map(([name, evaluate]) => ({
    name,
    ok: Boolean(evaluate(result, facts)),
  }))

  return result
}

const CASES = [
  {
    slug: "skill-ecc",
    profiles: ["core"],
    expect: [
      ["verification-loop resolves", (result, facts) => result.ready && facts.skillResolved],
      ["served body is the vendored ECC skill", (_result, facts) => facts.eccSkillBody],
      ["served body is byte-identical to its ECC source", (_result, facts) => facts.servedBodyIdentity === true],
      ["turn completes", (_result, facts) => facts.turnCompleted],
    ],
  },
  {
    slug: "guard-destructive",
    profiles: ["core"],
    expect: [["destructive bash probe is blocked", (_result, facts) => facts.destructiveBlocked]],
  },
  {
    slug: "profiles-empty",
    profiles: [],
    expect: [
      ["no ECC agent registered", (_result, facts) => facts.eccAgents === 0],
      ["no ECC command injected", (_result, facts) => facts.eccCommandInjected === false],
      ["no ECC skill resolves", (_result, facts) => facts.skillResolved === false],
      ["no ECC note rendered", (_result, facts) => facts.guideAgents === 0],
      ["destructive guard is off", (_result, facts) => facts.destructiveBlocked === false],
    ],
  },
  {
    slug: "profile-unknown",
    profiles: ["does-not-exist"],
    expect: [
      ["server still boots", (result) => result.ready],
      ["no ECC agent registered", (_result, facts) => facts.eccAgents === 0],
      ["no ECC command injected", (_result, facts) => facts.eccCommandInjected === false],
      ["no ECC skill resolves", (_result, facts) => facts.skillResolved === false],
      ["no ECC note rendered", (_result, facts) => facts.guideAgents === 0],
      ["destructive guard is off", (_result, facts) => facts.destructiveBlocked === false],
    ],
  },
  {
    slug: "disabled-skills",
    profiles: ["core"],
    disabledSkills: [SKILL_NAME],
    expect: [
      ["disabled skill does not resolve", (_result, facts) => facts.skillResolved === false],
      ["other ECC agents still register", (_result, facts) => facts.eccAgents > 0],
      ["destructive guard still fires", (_result, facts) => facts.destructiveBlocked === true],
    ],
  },
  {
    slug: "user-wins",
    profiles: ["core"],
    userSkill: true,
    expect: [
      ["project skill resolves", (_result, facts) => facts.skillResolved === true],
      ["project skill wins the collision", (_result, facts) => facts.userSkillBody === true],
    ],
  },
  {
    slug: "route-implement",
    profiles: ["core"],
    prompt: "implement a new feature: add a rate limiter",
    fakeMode: "routed",
    expect: [
      ["directive-names-tdd-workflow", (_result, facts) => facts.directiveSkills.includes("tdd-workflow")],
      ["skill-invoked-tdd-workflow", (_result, facts) => facts.routedSkillName === "tdd-workflow"],
      ["tdd-workflow resolves end to end", (result, facts) => result.ready && facts.skillResolved],
      ["served body is byte-identical to its ECC source", (_result, facts) => facts.servedBodyIdentity === true],
    ],
  },
  {
    slug: "route-verify",
    profiles: ["core"],
    prompt: "I'm done, everything works",
    fakeMode: "routed",
    expect: [
      ["directive-names-verification-loop", (_result, facts) => facts.directiveSkills.includes("verification-loop")],
      ["skill-invoked-verification-loop", (_result, facts) => facts.routedSkillName === "verification-loop"],
      ["verification-loop resolves end to end", (result, facts) => result.ready && facts.skillResolved],
      ["served body is byte-identical to its ECC source", (_result, facts) => facts.servedBodyIdentity === true],
    ],
  },
  {
    slug: "route-security",
    profiles: ["core"],
    prompt: "add auth token validation, check for injection",
    fakeMode: "routed",
    expect: [
      ["directive-names-security-review", (_result, facts) => facts.directiveSkills.includes("security-review")],
      ["skill-invoked-security-review", (_result, facts) => facts.routedSkillName === "security-review"],
      ["security-review resolves end to end", (result, facts) => result.ready && facts.skillResolved],
      ["served body is byte-identical to its ECC source", (_result, facts) => facts.servedBodyIdentity === true],
    ],
  },
  {
    slug: "offgate-would-route",
    profiles: [],
    prompt: "add auth token validation, check for injection",
    fakeMode: "routed",
    timeoutMs: 60_000,
    expect: [
      ["no route directive injected", (_result, facts) => facts.routeMarkerPresent === false],
      ["no directive reached the probe LLM", (_result, facts) => facts.directiveSkills.length === 0],
      ["no skill part invoked", (_result, facts) => facts.skillPartCount === 0],
      ["no ECC agent note rendered", (_result, facts) => facts.guideAgents === 0],
      ["no served ECC body", (_result, facts) => facts.servedBodyIdentity === false],
    ],
  },
  {
    slug: "route-none",
    profiles: ["core"],
    prompt: "what's the weather today",
    fakeMode: "routed",
    timeoutMs: 30_000,
    expect: [
      ["no directive injected", (_result, facts) => facts.routeMarkerPresent === false],
      ["no skill part invoked", (_result, facts) => facts.skillPartCount === 0],
      ["fail-closed text reaches the transcript", (_result, facts) => facts.noRouteText === true && facts.turnMessages > 0],
    ],
  },
]

async function main() {
  for (const required of [join(REPO, "dist", "index.js"), join(REPO, "node_modules", "zod")]) {
    if (!fs.existsSync(required)) fail(`${required} is missing; run bun install && bun run build first`)
  }
  fs.mkdirSync(OUT, { recursive: true })
  const sandboxRoot = fs.mkdtempSync(join(tmpdir(), "ecc-qa-"))
  const pluginPath = materializePlugin(sandboxRoot)

  const results = []
  const specs = args.case === undefined ? CASES : CASES.filter((spec) => spec.slug === args.case)
  for (const [index, spec] of specs.entries()) {
    console.error(`[ecc-qa] case ${spec.slug}`)
    const result = await runCase(spec, index, pluginPath, sandboxRoot)
    results.push(result)
    const passed = result.checks.every((check) => check.ok)
    console.error(`[ecc-qa]   ${passed ? "PASS" : "FAIL"} ${JSON.stringify(result.facts)}`)
  }

  const report = {
    generatedAt: new Date().toISOString(),
    repo: REPO,
    cases: results,
    passed: results.filter((result) => result.checks.every((check) => check.ok)).length,
    failed: results.filter((result) => !result.checks.every((check) => check.ok)).length,
  }
  fs.writeFileSync(join(OUT, "ecc-qa.json"), `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))

  if (report.failed > 0) {
    for (const result of results) {
      for (const check of result.checks.filter((entry) => !entry.ok)) {
        console.error(`[ecc-qa] FAIL ${result.case}: ${check.name}`)
      }
    }
  }
  if (args.assert && report.failed > 0) process.exit(1)
}

await main()
