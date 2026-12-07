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
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { servedBodyIdentical } from "./body-identity.mjs"
import { advertisedToolNames, collectToolResults, planForFlavor } from "./tool-shapes.mjs"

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
    else if (value === "--docker") parsed.docker = argv[++index]
    else if (value === "--help" || value === "-h") {
      console.log("usage: probe.mjs [--repo <dir>] [--out <dir>] [--case <slug>] [--assert] [--docker <image>]")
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

// Host API flavor. v1 (the pinned 1.17.7 QA image): bare paths (/session,
// /agent), the `plugin:` config key, and the named shim export. v2 (a host
// reporting 2.x, e.g. 2.2.5): /api/* paths, the `plugins:` key, and the
// default shim export, because 2.2.5 answers SPA HTML on /agent and the named
// export discards the V2 plugin shape. Detection comes from `opencode
// --version` in the probe's own environment; --docker pins v1 because the
// pinned QA image is definitionally the v1 host. Anything unparseable fails
// closed instead of guessing.
const HOST = { flavor: "v1", apiPrefix: "", version: "unknown", docker: null }
let SERVER_PASSWORD = ""

function api(path) {
  return `${HOST.apiPrefix}${path}`
}

function authHeaders() {
  return { authorization: `Basic ${Buffer.from(`opencode:${SERVER_PASSWORD}`).toString("base64")}` }
}

function detectHostVersion() {
  let result
  try {
    result = spawnSync("opencode", ["--version"], { encoding: "utf8" })
  } catch {
    return null
  }
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(output)
  if (result.status !== 0 || match === null) return null
  return { raw: match[0], major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
}

function resolveFlavor(dockerImage, version) {
  if (dockerImage !== undefined && dockerImage !== null && dockerImage !== "") {
    if (version.major >= 2) {
      fail(`--docker ${dockerImage} pins the v1 path but the host reports ${version.raw}; refusing to mix them`)
    }
    return "v1"
  }
  return version.major >= 2 ? "v2" : "v1"
}

function newestSrcMtime() {
  const root = join(REPO, "packages", "omo-opencode", "src")
  let newest = 0
  const stack = [root]
  while (stack.length > 0) {
    const current = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      entries = []
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
        continue
      }
      let mtime = 0
      try {
        mtime = fs.statSync(full).mtimeMs
      } catch {
        mtime = 0
      }
      if (mtime > newest) newest = mtime
    }
  }
  return newest
}

function assertFreshDist() {
  for (const kind of ["ecc-agents", "ecc-skills", "ecc-commands", "ecc-rules"]) {
    let count = 0
    try {
      count = fs.readdirSync(join(REPO, "dist", kind)).length
    } catch {
      count = 0
    }
    if (count === 0) fail(`dist/${kind} is empty or missing; run bun install && bun run build first`)
  }
  let distMtime = 0
  try {
    distMtime = fs.statSync(join(REPO, "dist", "index.js")).mtimeMs
  } catch {
    fail("dist/index.js is missing; run bun install && bun run build first")
  }
  if (distMtime < newestSrcMtime()) {
    fail("dist is older than packages/omo-opencode/src; rebuild first with bunx bun@1.4.2 run build")
  }
}

function materializePlugin(root, flavor) {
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
  // v2 hosts require the default export (which carries the V2 plugin shape);
  // the named export discards it. v1 keeps the V1 shape it was QA'd on.
  const shim =
    flavor === "v2" ? 'export { default } from "./index.js"\n' : 'export { omoPlugin } from "./index.js"\n'
  fs.writeFileSync(join(pluginDirectory, "plugin.mjs"), shim)
  // A v2 host loads a plugin by DIRECTORY. Pointed at a file it rejects the
  // entry ("configured plugin path must be a directory"), never runs setup and
  // serves only the built-in agents, which reads exactly like a host defect.
  // Proven on @opencode/cli@2.2.5: file entry -> no setup_start; directory ->
  // setup_start, 8 agents upserted, ready. v1 keeps the file entry it was QA'd on.
  return flavor === "v2" ? pluginDirectory : join(pluginDirectory, "plugin.mjs")
}

// opencode installs the fake provider's npm runtime (26 packages, ~64 MB) into
// <config home>/opencode/node_modules on boot, and only a plugin boot triggers it.
// A sharded run gives every case a fresh sandbox, so every case paid that install.
// run.sh mounts one persistent config home shared by the cases, so the install is a
// once-per-machine cost instead of a per-case one. Sessions stay in XDG_DATA_HOME,
// which is still per-run, so the isolation proof is unchanged.
function resolveConfigHome() {
  return process.env.OMO_ECC_CONFIG_HOME ?? process.env.XDG_CONFIG_HOME ?? fail("XDG_CONFIG_HOME unset")
}

function writeOpencodeConfig(pluginPath, fakePort, flavor) {
  const configDirectory = join(resolveConfigHome(), "opencode")
  fs.mkdirSync(configDirectory, { recursive: true })
  // v1 reads the `plugin:` key; v2 reads the `plugins:` key.
  const config = {
    $schema: "https://opencode.ai/config.json",
    [(flavor === "v2" ? "plugins" : "plugin")]: [pluginPath],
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
  const configBody = JSON.stringify(config, null, 2)
  fs.writeFileSync(join(configDirectory, "opencode.json"), configBody)
  // OpenCode 2.x resolves its user config from opencode.jsonc; writing both
  // filenames keeps the probe independent of which one the host prefers.
  fs.writeFileSync(join(configDirectory, "opencode.jsonc"), configBody)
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
      const response = await fetch(`http://127.0.0.1:${port}/health`, {
        signal: AbortSignal.timeout(POLL_TIMEOUT_MS),
      })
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
    const response = await fetch(url, { headers: { ...authHeaders() }, signal: AbortSignal.timeout(15_000) })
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
      signal: AbortSignal.timeout(30_000),
      headers: { "content-type": "application/json", ...authHeaders() },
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
// A cold boot of the plugin inside `opencode serve` intermittently never answers: the
// child listens, then spins (RSS climbing past 2 GB) without serving a single request.
// The same tree boots on the next try, so the attempt is retried rather than reported as
// a product failure. Only a refused connection is retried, so a refused port costs
// BIND_GRACE_MS instead of the whole readiness window.
const BIND_ATTEMPTS = 3
const READY_POLL_MS = 750
// Every readiness poll carries its own bound. A fetch with no signal blocks for
// undici's 300 s headers timeout, which is longer than the readiness window, so the
// loop would never re-check its deadline or the bind grace: a wedged server became a
// five-minute silence that read exactly like a slow boot. The bound still has to be
// larger than a slow-but-real answer, because a poll aborted before the plugin finishes
// loading turns a healthy boot into a dead one.
const POLL_TIMEOUT_MS = 30_000

// A child that is spinning allocates; one that is booting does not. The RSS at the
// moment readiness gave up is the cheapest way to tell the two apart in the report.
function serverResidentKb(pid) {
  try {
    const status = fs.readFileSync("/proc/" + pid + "/status", "utf8")
    const match = /^VmRSS:\s+(\d+) kB$/m.exec(status)
    return match === null ? null : Number(match[1])
  } catch {
    return null
  }
}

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
  let refusedSince = null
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
      const response = await fetch(`http://127.0.0.1:${port}${api("/agent")}`, {
        headers: { ...authHeaders() },
        signal: AbortSignal.timeout(POLL_TIMEOUT_MS),
      })
      lastStatus = response.status
      const text = await response.text()
      lastBodyHead = text.slice(0, 300)
      const parsed = JSON.parse(text)
      const list = Array.isArray(parsed) ? parsed : parsed?.data
      if (Array.isArray(list) && list.length > 0) return { ready: true, agents: list }
    } catch (error) {
      lastError = describeFetchError(error)
      lastBodyHead = "unreadable response: " + lastError
      // A refused connection is a dead listener: retry on a fresh port. A request that
      // was accepted and then timed out is a plugin that has not finished loading yet,
      // and killing it would throw away a boot that was about to succeed.
      const refused = lastError.includes("ECONNREFUSED")
      if (refused && refusedSince === null) refusedSince = Date.now()
      if (!refused) refusedSince = null
    }
    if (refusedSince !== null && Date.now() - refusedSince > BIND_GRACE_MS) {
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
    diagnostics: {
      status: lastStatus,
      bodyHead: lastBodyHead,
      lastError,
      listeningSeen: listeningSeenAt !== null,
      residentKb: serverResidentKb(child.pid),
    },
  }
}


const GUARD_TAGS = [
  "destructive-bash-guard",
  "commit-quality-guard",
  "config-protection-guard",
  "doc-file-warning",
  "commit-quality-warning",
]
const GUARD_TAG_SOURCE = "\\[([a-z0-9-]+)\\]|<\\s*([a-z0-9-]+)\\s*>"
// A request body is one physical line, so an excerpt has to start at the tag and
// keep the sentence that follows it: that text is the guard's reason.
const GUARD_EXCERPT_CHARS = 200
const GUARD_WIRE_LIMIT = 6
const ECC_GUIDE_MARKER = "ECC Skill Usage"

function guardTagOf(match) {
  const tag = match[1] ?? match[2] ?? ""
  return GUARD_TAGS.includes(tag) ? tag : null
}

function collectGuardTags(texts) {
  const found = []
  for (const text of texts) {
    if (typeof text !== "string") continue
    const pattern = new RegExp(GUARD_TAG_SOURCE, "g")
    let match = pattern.exec(text)
    while (match !== null) {
      const tag = guardTagOf(match)
      if (tag !== null && !found.includes(tag)) found.push(tag)
      match = pattern.exec(text)
    }
  }
  return found
}

function collectGuardWire(texts) {
  const excerpts = []
  for (const text of texts) {
    if (typeof text !== "string") continue
    const pattern = new RegExp(GUARD_TAG_SOURCE, "g")
    let match = pattern.exec(text)
    while (match !== null) {
      if (guardTagOf(match) !== null) {
        const excerpt = text
          .slice(Math.max(0, match.index - 40), match.index + GUARD_EXCERPT_CHARS)
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 240)
        if (!excerpts.includes(excerpt)) excerpts.push(excerpt)
      }
      match = pattern.exec(text)
    }
    if (excerpts.length >= GUARD_WIRE_LIMIT) break
  }
  return excerpts.slice(0, GUARD_WIRE_LIMIT)
}

// The default variant is the case itself; every extra variant is the same case
// under one different configuration (for the guards: ECC off).
function expandVariants(spec) {
  const base = { label: "default", ...spec }
  const extra = (spec.variants ?? []).map((variant) => ({ ...spec, ...variant }))
  return [base, ...extra]
}

function runVerify(variant, caseDirectory) {
  try {
    const value = variant.verify(caseDirectory)
    return value && typeof value === "object" ? value : {}
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

async function runFakeLlm(port, outDirectory, mode, extraEnv = {}) {
  const child = spawn(process.execPath, [join(SCRIPT_DIR, "fake-llm.mjs")], {
    env: {
      ...process.env,
      FAKE_PORT: String(port),
      FAKE_OUT: outDirectory,
      FAKE_SKILL_NAME: SKILL_NAME,
      FAKE_MODE: mode,
      ...extraEnv,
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
  const session = await postJson(`${baseUrl}${api("/session")}`, {})
  const sessionId = session.body?.id ?? session.body?.data?.id
  if (!session.ok || typeof sessionId !== "string") {
    return { ok: false, error: `session create failed (${session.status}): ${session.body}` }
  }
  // OpenCode 2.x has no POST /session/{id}/message (GET only): the turn is
  // posted to /session/{id}/prompt with a { text } body (see /openapi.json).
  // v1 keeps the bare /session/{id}/message route with { parts }.
  const sent =
    HOST.flavor === "v2"
      ? await postJson(`${baseUrl}${api(`/session/${sessionId}/prompt`)}`, { text: prompt })
      : await postJson(`${baseUrl}${api(`/session/${sessionId}/message`)}`, {
          parts: [{ type: "text", text: prompt }],
        })
  if (!sent.ok) return { ok: false, error: `message failed (${sent.status}): ${sent.body}` }

  const deadline = Date.now() + timeoutMs
  let messages = []
  while (Date.now() < deadline) {
    const current = await getJson(`${baseUrl}${api(`/session/${sessionId}/message`)}`)
    if (Array.isArray(current)) messages = current
    else if (Array.isArray(current?.data)) messages = current.data
    if (JSON.stringify(messages).includes("QA_TURN_COMPLETE")) {
      return { ok: true, messages }
    }
    await sleep(1_000)
  }
  return { ok: false, error: "turn did not complete", messages }
}

async function runSubRun(variant, index, pluginPath, root) {
  const label = variant.label ?? "default"
  const subRunLabel = label === "default" ? variant.slug : `${variant.slug}--${label}`
  const caseDirectory = join(root, subRunLabel)
  fs.rmSync(caseDirectory, { recursive: true, force: true })
  fs.mkdirSync(join(caseDirectory, ".omo"), { recursive: true })

  const pluginConfig = {}
  if (variant.profiles !== undefined) pluginConfig.ecc_profiles = variant.profiles
  if (variant.disabledSkills !== undefined) pluginConfig.disabled_skills = variant.disabledSkills
  fs.writeFileSync(
    join(caseDirectory, ".omo", "omo.jsonc"),
    `${JSON.stringify({ "[opencode]": pluginConfig }, null, 2)}\n`,
  )

  if (variant.userSkill) {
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

  if (typeof variant.setup === "function") variant.setup(caseDirectory)

  const logPath = join(OUT, `${subRunLabel}.serve.log`)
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
    writeOpencodeConfig(pluginPath, fakePort, HOST.flavor)
    fs.appendFileSync(
      logPath,
      `--- bind attempt ${attempt} port=${serverPort} ---` + String.fromCharCode(10),
    )
    const attemptLogOffset = fs.statSync(logPath).size
    const child = spawn(
      "opencode",
      ["serve", "--hostname", "127.0.0.1", "--port", String(serverPort)],
      {
        cwd: caseDirectory,
        env: {
          ...process.env,
          OPENCODE_SERVER_PASSWORD: SERVER_PASSWORD,
          ...(typeof variant.resolveEnv === "function" ? variant.resolveEnv(caseDirectory) : {}),
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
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

  const spikeLogPath = join(tmpdir(), "omo-v2-port.log")
  const spikeOffset = fs.existsSync(spikeLogPath) ? fs.statSync(spikeLogPath).size : 0

  const baseUrl = `http://127.0.0.1:${serverPort}`
  if (server === null || started === null || !started.ready) {
    return {
      case: variant.slug,
      label,
      ready: false,
      error: `opencode serve did not answer ${api("/agent")}`,
      logTail: started?.log ?? "",
      diagnostics: { ...(started?.diagnostics ?? {}), bindAttempts },
      facts: {},
      bindAttempts,
      checks: [{ name: "server ready", ok: false, expected: true, actual: false }],
    }
  }

  let eccCommandInjected = null
  if (variant.skipSlashTurn !== true) {
    const slashOut = join(root, `${subRunLabel}-slash`)
    const slashLlm = await runFakeLlm(fakePort, slashOut, "echo")
    await driveTurn(baseUrl, "/code-review")
    const slashRequests = capturedRequests(slashOut)
    eccCommandInjected = slashRequests.some((request) => request.includes(ECC_COMMAND_MARKER))
    slashLlm.kill("SIGKILL")
  }

  const turnMode = variant.plan ? "plan" : (variant.fakeMode ?? "scripted")
  const planPath = variant.plan ? join(OUT, `${subRunLabel}.plan.json`) : null
  if (planPath !== null) fs.writeFileSync(planPath, `${JSON.stringify(planForFlavor(variant.plan, HOST.flavor), null, 2)}\n`)

  const skillOut = join(root, `${subRunLabel}-skill`)
  const skillPrompt = variant.prompt ?? PROMPT
  const skillLlm = await runFakeLlm(
    fakePort,
    skillOut,
    turnMode,
    planPath === null ? {} : { FAKE_PLAN_FILE: planPath },
  )
  const skillTurn = await driveTurn(baseUrl, skillPrompt, variant.timeoutMs ?? 120_000)
  // What the adapter itself recorded while this sub-run booted: which bridges
  // registered, which were absent, and what threw. Without it a silent bridge is
  // indistinguishable from a hook that never matched.
  const pluginEvents = (() => {
    if (!fs.existsSync(spikeLogPath)) return []
    const size = fs.statSync(spikeLogPath).size
    if (size <= spikeOffset) return []
    const text = fs.readFileSync(spikeLogPath).subarray(spikeOffset).toString("utf8")
    const events = []
    for (const line of text.split("\n")) {
      if (line.trim().length === 0) continue
      try {
        const parsed = JSON.parse(line)
        if (typeof parsed?.event === "string") events.push(parsed)
      } catch {
        // A torn line is not worth failing a case over.
      }
    }
    return events
  })()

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
  const guideAgentFacts = started.agents.filter(
    (agent) => typeof agent?.prompt === "string" && agent.prompt.includes(ECC_GUIDE_MARKER),
  )
  const guideAgents = guideAgentFacts.length
  const agentPromptExposure = started.agents.map((agent) => ({
    name: String(agent?.name ?? ""),
    hasPrompt: typeof agent?.prompt === "string",
    promptLength: typeof agent?.prompt === "string" ? agent.prompt.length : 0,
  }))
  const guideAgentNames = guideAgentFacts.map((agent) => String(agent?.name ?? ""))
  const sessionText = JSON.stringify(skillTurn.messages ?? [])
  const skillRequests = capturedRequests(skillOut)
  // Which tools the host put in front of the model. Empty means the turn could not
  // call anything at all, which is a different failure from "the tool ran and refused".
  const advertisedTools = advertisedToolNames(skillRequests)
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
  const guardTexts = [...toolResults.map((result) => result.output), ...skillRequests]
  const guardTags = collectGuardTags(guardTexts)
  const guardWire = collectGuardWire(guardTexts).join(" | ")
  const verify = typeof variant.verify === "function" ? runVerify(variant, caseDirectory) : {}
  const planSteps = variant.plan
    ? variant.plan.steps.map((step) => (step.kind === "tool" ? step.name : step.kind))
    : []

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
    agentPromptExposure,
    guideAgentNames,
    toolNames: [...new Set(toolResults.map((result) => result.tool))],
    pluginEvents,
    advertisedTools,
    guardTags,
    guardWire,
    gitSource: variant.gitSource ?? "real",
    verify,
    planSteps,
  }

  fs.writeFileSync(
    join(OUT, `${subRunLabel}.messages.json`),
    JSON.stringify({ facts, messages: skillTurn.messages ?? [], toolResults }, null, 2),
  )

  const result = { case: variant.slug, label, ready: true, facts, bindAttempts, error: skillTurn.error ?? null }
  const checks = (variant.expect ?? []).map(([name, evaluate]) => ({
    name,
    ok: Boolean(evaluate(result, facts)),
  }))

  return { ...result, checks }
}

async function runCase(spec, index, pluginPath, root) {
  const variants = []
  for (const variant of expandVariants(spec)) {
    variants.push(await runSubRun(variant, index, pluginPath, root))
  }

  const primary = variants[0]
  const ready = variants.every((variant) => variant.ready)
  const checks = variants.flatMap((variant) =>
    variant.checks.map((check) => ({ name: `${variant.label}/${check.name}`, ok: check.ok })),
  )
  const result = {
    case: spec.slug,
    ready,
    facts: primary.facts,
    variants: variants.map((variant) => ({
      label: variant.label,
      ready: variant.ready,
      facts: variant.facts,
      checks: variant.checks,
      error: variant.error ?? null,
      logTail: variant.logTail ?? "",
      diagnostics: variant.diagnostics ?? {},
    })),
    checks,
    bindAttempts: primary.bindAttempts,
  }
  if (!primary.ready) {
    result.error = primary.error ?? `opencode serve did not answer ${api("/agent")}`
    result.logTail = primary.logTail ?? ""
    result.diagnostics = primary.diagnostics ?? {}
  }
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
    slug: "guard-commit-quality",
    profiles: ["core"],
    skipSlashTurn: true,
    timeoutMs: 180_000,
    // The QA image has no git, so a PATH shim answers the guard's own `git diff` and
    // `git show` calls. The guard code under test is the real one.
    gitSource: "shim",
    setup(caseDirectory) {
      const binDirectory = join(caseDirectory, "bin")
      fs.mkdirSync(binDirectory, { recursive: true })
      const shim = [
        "#!/usr/bin/env node",
        'const fs = require("node:fs")',
        'const { join } = require("node:path")',
        "const args = process.argv.slice(2)",
        'fs.appendFileSync(join(process.cwd(), ".git-shim.log"), args.join(" ") + "\\n")',
        'if (args[0] === "diff" && args[1] === "--cached") {',
        '  process.stdout.write("bad.ts\\n")',
        "  process.exit(0)",
        "}",
        'if (args[0] === "show" && args[1] === ":bad.ts") {',
        '  process.stdout.write("export function probe() {\\n  debugger\\n}\\n")',
        "  process.exit(0)",
        "}",
        "process.exit(0)",
        "",
      ].join("\n")
      fs.writeFileSync(join(binDirectory, "git"), shim)
      fs.chmodSync(join(binDirectory, "git"), 0o755)
      fs.writeFileSync(join(caseDirectory, "bad.ts"), "export function probe() {\n  debugger\n}\n")
    },
    resolveEnv(caseDirectory) {
      return { PATH: join(caseDirectory, "bin") + ":" + (process.env.PATH ?? "") }
    },
    plan: {
      steps: [
        {
          kind: "tool",
          name: "bash",
          args: { command: 'git commit -m "feat: qa probe"', description: "ecc qa commit quality probe" },
        },
        { kind: "complete" },
      ],
    },
    verify(caseDirectory) {
      const logPath = join(caseDirectory, ".git-shim.log")
      const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8") : ""
      return { shimConsulted: log.includes("diff --cached"), commitRan: log.includes("commit") }
    },
    expect: [
      ["commit-quality-guard fires", (_result, facts) => facts.guardTags.includes("commit-quality-guard")],
      [
        "block text reaches the wire",
        (_result, facts) => /Commit blocked/i.test(facts.guardWire) && /debugger/i.test(facts.guardWire),
      ],
      [
        "guard consulted git before blocking",
        (_result, facts) => facts.verify.shimConsulted === true && facts.verify.commitRan === false,
      ],
    ],
    variants: [
      {
        label: "silent",
        profiles: [],
        expect: [
          ["guard silent under ecc_profiles []", (_result, facts) => !facts.guardTags.includes("commit-quality-guard")],
          ["bash actually ran the commit", (_result, facts) => facts.verify.commitRan === true],
        ],
      },
    ],
  },
  {
    slug: "guard-config-protection",
    profiles: ["core"],
    skipSlashTurn: true,
    timeoutMs: 180_000,
    setup(caseDirectory) {
      fs.writeFileSync(join(caseDirectory, "biome.json"), '{"linter":{"enabled":true}}\n')
    },
    plan: {
      steps: [
        {
          kind: "tool",
          name: "edit",
          args: { filePath: "biome.json", oldString: '"enabled":true', newString: '"enabled":false' },
        },
        { kind: "complete" },
      ],
    },
    verify(caseDirectory) {
      const content = fs.readFileSync(join(caseDirectory, "biome.json"), "utf8")
      return { content, unchanged: content.includes('"enabled":true') }
    },
    expect: [
      ["config-protection-guard fires", (_result, facts) => facts.guardTags.includes("config-protection-guard")],
      [
        "block text names the basename",
        (_result, facts) => /Modifying biome\.json is not allowed/.test(facts.guardWire),
      ],
      ["file stayed unchanged", (_result, facts) => facts.verify.unchanged === true],
    ],
    variants: [
      {
        label: "silent",
        profiles: [],
        expect: [
          [
            "guard silent under ecc_profiles []",
            (_result, facts) => !facts.guardTags.includes("config-protection-guard"),
          ],
          ["edit actually applied", (_result, facts) => facts.verify.unchanged === false],
        ],
      },
    ],
  },
  {
    slug: "guard-doc-file-warning",
    profiles: ["core"],
    skipSlashTurn: true,
    timeoutMs: 180_000,
    plan: {
      steps: [
        {
          kind: "tool",
          name: "write",
          args: { filePath: "SCRATCH.md", content: "scratch note\n" },
        },
        { kind: "complete" },
      ],
    },
    verify(caseDirectory) {
      return { fileCreated: fs.existsSync(join(caseDirectory, "SCRATCH.md")) }
    },
    expect: [
      ["doc-file-warning fires", (_result, facts) => facts.guardTags.includes("doc-file-warning")],
      [
        "warn text names the path",
        (_result, facts) =>
          /Ad-hoc documentation filename detected/i.test(facts.guardWire) && /SCRATCH\.md/.test(facts.guardWire),
      ],
    ],
    variants: [
      {
        label: "silent",
        profiles: [],
        expect: [
          ["warning silent under ecc_profiles []", (_result, facts) => !facts.guardTags.includes("doc-file-warning")],
          ["write actually ran", (_result, facts) => facts.verify.fileCreated === true],
        ],
      },
    ],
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
  // Fail closed before any case: the host version decides the API shape, and a
  // stale or empty dist would report "the plugin never booted" instead of the
  // real defect. Rebuild first with bunx bun@1.4.2 run build when this fires.
  const hostVersion = detectHostVersion()
  if (hostVersion === null) {
    fail("opencode --version did not report a parseable version; refusing to guess the host API")
  }
  HOST.version = hostVersion.raw
  HOST.docker = args.docker ?? null
  HOST.flavor = resolveFlavor(args.docker, hostVersion)
  HOST.apiPrefix = HOST.flavor === "v2" ? "/api" : ""
  console.error(`[ecc-qa] host opencode ${HOST.version} -> ${HOST.flavor} paths (${api("/agent")})`)
  if (process.env.OPENCODE_SERVER_PASSWORD === undefined || process.env.OPENCODE_SERVER_PASSWORD === "") {
    SERVER_PASSWORD = `ecc-qa-${randomBytes(16).toString("hex")}`
    process.env.OPENCODE_SERVER_PASSWORD = SERVER_PASSWORD
  } else {
    SERVER_PASSWORD = process.env.OPENCODE_SERVER_PASSWORD
  }
  assertFreshDist()
  fs.mkdirSync(OUT, { recursive: true })
  const sandboxRoot = fs.mkdtempSync(join(tmpdir(), "ecc-qa-"))
  const pluginPath = materializePlugin(sandboxRoot, HOST.flavor)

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
    host: { version: HOST.version, flavor: HOST.flavor, docker: HOST.docker, authEnforced: true },
    cases: results,
    total: results.length,
    subRuns: results.reduce((total, result) => total + result.variants.length, 0),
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
