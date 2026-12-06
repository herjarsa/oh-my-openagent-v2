// Cross-platform entry for the ECC QA driver.
//
// `bun run qa:ecc` must work on a Windows dev host (where bare `bash` is a
// broken WSL shim) AND on Linux CI (where a Windows absolute path does not
// exist). A bare interpreter name in `package.json` cannot satisfy both, so
// this launcher resolves the interpreter at runtime and execs `run.sh` with
// the caller's arguments, propagating the exit code.
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))

const WINDOWS_GIT_BASH = "C:\\Program Files\\Git\\bin\\bash.exe"

function resolveBash() {
  if (process.platform === "win32" && existsSync(WINDOWS_GIT_BASH)) return WINDOWS_GIT_BASH
  return "bash"
}

const bash = resolveBash()
const run = spawnSync(bash, [join(here, "run.sh"), ...process.argv.slice(2)], { stdio: "inherit" })
if (run.error) {
  console.error(`[qa:ecc] cannot start ${bash}: ${run.error.message}`)
  process.exit(127)
}
process.exit(run.status ?? 1)
