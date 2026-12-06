#!/usr/bin/env node
// bin/oh-my-opencode.js
// Fork entry: runs the fork's own bundled CLI from dist/ — no platform packages.
// The published tarball ships dist/cli (bun target) and dist/cli-node (node
// fallback); this shim picks one and never resolves an external *-platform package.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

function getSignalExitCode(signal) {
  const signalCodeByName = {
    SIGINT: 2,
    SIGILL: 4,
    SIGKILL: 9,
    SIGTERM: 15,
  };

  return 128 + (signalCodeByName[signal] ?? 1);
}

function getWrapperPackageName() {
  try {
    const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    return packageJson.name || "oh-my-opencode";
  } catch {
    return "oh-my-opencode";
  }
}

function getPackageBareName(packageName) {
  return packageName.split("/").pop() || packageName;
}

function getWrapperPackageRoot() {
  return fileURLToPath(new URL("..", import.meta.url));
}

function readInstallerCommand(args) {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--platform" || arg === "--repo-root") {
      index += 1;
      continue;
    }
    if (arg.startsWith("-")) continue;
    return arg;
  }
  return undefined;
}

function maybeRunLazyCodexNodeInstaller(invocationName) {
  if (invocationName !== "lazycodex" && invocationName !== "lazycodex-ai") return false;
  const command = readInstallerCommand(process.argv.slice(2));
  if (command !== "update" && command !== "uninstall") return false;

  const installerPath = fileURLToPath(new URL("../packages/omo-codex/scripts/install-local.mjs", import.meta.url));
  if (!existsSync(installerPath)) return false;

  const result = spawnSync(process.execPath, [installerPath, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: {
      ...process.env,
      OMO_INVOCATION_NAME: invocationName,
      OMO_WRAPPER_PACKAGE_ROOT: getWrapperPackageRoot(),
    },
  });
  if (result.signal) {
    process.exit(getSignalExitCode(result.signal));
  }
  process.exit(result.status ?? 1);
}

/**
 * Determine which bin name the user invoked us with (oh-my-opencode, oh-my-openagent, omo, lazycodex).
 * Propagated to the bundled CLI via OMO_INVOCATION_NAME so it can route accordingly
 * (e.g. `lazycodex` defaults to the Codex install flow).
 * @returns {string}
 */
function getInvocationName(wrapperPackageName) {
  if (process.env.OMO_INVOCATION_NAME) {
    return process.env.OMO_INVOCATION_NAME;
  }
  const wrapperBareName = getPackageBareName(wrapperPackageName);
  if (wrapperBareName === "lazycodex" || wrapperBareName === "lazycodex-ai") {
    return wrapperBareName;
  }
  const argv1 = process.argv[1] ?? "";
  if (!argv1) {
    return "oh-my-opencode";
  }
  return basename(argv1, ".js").replace(/\.exe$/, "");
}

function exitFromResult(result, failureLabel) {
  if (result.error) {
    console.error(`\noh-my-opencode: ${failureLabel}: ${result.error.message}\n`);
    process.exit(2);
  }

  if (result.signal) {
    process.exit(getSignalExitCode(result.signal));
  }

  process.exit(result.status ?? 1);
}

function runNodeCli(nodeCliPath, args, env, reason) {
  if (!existsSync(nodeCliPath)) {
    if (reason) {
      console.error(`\noh-my-opencode: ${reason}; no node CLI fallback at ${nodeCliPath}\n`);
    } else {
      console.error(`\noh-my-opencode: packaged node CLI not found at ${nodeCliPath}\n`);
    }
    process.exit(2);
  }

  if (reason) {
    console.error(`oh-my-opencode: ${reason}; falling back to the node CLI at ${nodeCliPath}`);
  }

  const result = spawnSync(process.execPath, [nodeCliPath, ...args], {
    stdio: "inherit",
    env,
  });
  exitFromResult(result, "failed to execute the node CLI");
}

function main() {
  const wrapperPackageName = getWrapperPackageName();
  const invocationName = getInvocationName(wrapperPackageName);
  maybeRunLazyCodexNodeInstaller(invocationName);

  const wrapperRoot = getWrapperPackageRoot();
  const cliPath = join(wrapperRoot, "dist", "cli", "index.js");
  const nodeCliPath = join(wrapperRoot, "dist", "cli-node", "index.js");
  const args = process.argv.slice(2);

  const hasBunCli = existsSync(cliPath);
  const hasNodeCli = existsSync(nodeCliPath);

  if (!hasBunCli && !hasNodeCli) {
    console.error(`\noh-my-opencode: packaged CLI not found.`);
    console.error(`Looked for ${cliPath}`);
    console.error(`and ${nodeCliPath}.`);
    console.error(`Run the build first: bun run build\n`);
    process.exit(1);
  }

  const childEnv = {
    ...process.env,
    OMO_INVOCATION_NAME: invocationName,
    OMO_WRAPPER_PACKAGE_ROOT: wrapperRoot,
  };

  if (process.env.OMO_RUNTIME === "node" || !hasBunCli) {
    runNodeCli(nodeCliPath, args, childEnv);
    return;
  }

  const bunBinary = process.env.BUN_BINARY || "bun";
  const result = spawnSync(bunBinary, [cliPath, ...args], {
    stdio: "inherit",
    env: childEnv,
  });

  if (result.error) {
    runNodeCli(nodeCliPath, args, childEnv, `bun is not available (${result.error.message})`);
    return;
  }

  if (result.signal === "SIGILL") {
    runNodeCli(
      nodeCliPath,
      args,
      childEnv,
      "bun crashed with SIGILL - this CPU lacks the instruction set bun requires (x86-64-v2/SSE4.2 or newer)",
    );
    return;
  }

  exitFromResult(result, "failed to execute Bun");
}

main();
