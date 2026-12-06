// postinstall.mjs
// Runs after npm install to verify the fork's bundled CLI is present

import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);

const MIN_OPENCODE_VERSION = "1.4.0";
const OPENCODE_VERSION_PROBE_TIMEOUT_MS = 3_000;
const OPENCODE_PLUGIN_PACKAGES = ["oh-my-opencode", "oh-my-openagent"];
const RENAME_NOTICE =
  "oh-my-openagent: the 'omo' command is now 'omo-agent-toolkit' (the old name was removed in this major release).";
const NATIVE_NOTICE =
  "oh-my-openagent: OmO Native (beta) is the same omo as one 'omo' command, with no OpenCode host: bun add -g omo-ai@beta";

/**
 * Parse version string into numeric parts
 * @param {string} version
 * @returns {number[]}
 */
function parseVersion(version) {
  return version
    .replace(/^v/, "")
    .split("-")[0]
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

/**
 * Compare two version strings
 * @param {string} current
 * @param {string} minimum
 * @returns {boolean} true if current >= minimum
 */
function compareVersions(current, minimum) {
  const currentParts = parseVersion(current);
  const minimumParts = parseVersion(minimum);
  const length = Math.max(currentParts.length, minimumParts.length);

  for (let index = 0; index < length; index++) {
    const currentPart = currentParts[index] ?? 0;
    const minimumPart = minimumParts[index] ?? 0;
    if (currentPart > minimumPart) return true;
    if (currentPart < minimumPart) return false;
  }

  return true;
}

/**
 * Check if opencode version meets minimum requirement
 * @returns {{ok: boolean, version: string | null}}
 */
function checkOpenCodeVersion() {
  try {
    const result = require("child_process").execSync("opencode --version", {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "ignore"],
      timeout: OPENCODE_VERSION_PROBE_TIMEOUT_MS,
    });
    const version = result.trim();
    const ok = compareVersions(version, MIN_OPENCODE_VERSION);
    return { ok, version };
  } catch {
    return { ok: true, version: null };
  }
}

function readMainPackageJson() {
  try {
    return JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  } catch {
    return null;
  }
}

function invalidateOpenCodePluginCache() {
  const cacheDir = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "opencode");
  const parentDirs = [cacheDir, join(cacheDir, "packages")];
  const prefixes = OPENCODE_PLUGIN_PACKAGES.map((packageName) => `${packageName}@`);

  for (const parentDir of parentDirs) {
    try {
      for (const entry of readdirSync(parentDir, { withFileTypes: true })) {
        if (entry.isDirectory() && prefixes.some((prefix) => entry.name.startsWith(prefix))) {
          rmSync(join(parentDir, entry.name), { recursive: true, force: true });
        }
      }
    } catch {
      // Cache invalidation is best-effort; postinstall should not fail package installs.
    }
  }
}

/**
 * The fork ships its own CLI bundles (dist/cli for bun, dist/cli-node for node).
 * There are no platform packages to resolve; a missing bundle means the build
 * did not run before packing.
 * @returns {string[]} relative paths of the bundled CLI entries that exist
 */
function findBundledCliEntries() {
  const candidates = ["dist/cli/index.js", "dist/cli-node/index.js"];
  return candidates.filter((relativePath) => {
    try {
      return existsSync(new URL(`./${relativePath}`, import.meta.url));
    } catch {
      return false;
    }
  });
}

function main() {
  // npm >= 7 hides lifecycle output unless --foreground-scripts, so this notice is
  // best-effort: the reliable migration surfaces are the CHANGELOG, docs, and README.
  console.log(RENAME_NOTICE);
  console.log(NATIVE_NOTICE);

  invalidateOpenCodePluginCache();

  // Check opencode version requirement
  const versionCheck = checkOpenCodeVersion();
  if (versionCheck.version && !versionCheck.ok) {
    console.warn(`⚠ oh-my-opencode requires OpenCode >= ${MIN_OPENCODE_VERSION}`);
    console.warn(`  Detected: ${versionCheck.version}`);
    console.warn(`  Please update OpenCode to avoid compatibility issues.`);
  }

  try {
    const bundledCliEntries = findBundledCliEntries();

    if (bundledCliEntries.length === 0) {
      throw new Error(
        "No bundled CLI found. Looked for dist/cli/index.js and dist/cli-node/index.js"
      );
    }

    const mainVersion = readMainPackageJson()?.version ?? "unknown";
    console.log(`✓ oh-my-openagent CLI installed (${bundledCliEntries.join(", ")}) at ${mainVersion}`);
  } catch (error) {
    console.warn(`⚠ oh-my-opencode: ${error.message}`);
    console.warn(`  The CLI may not work on this platform.`);
    // Don't fail installation - let user try anyway
  }
}

main();
