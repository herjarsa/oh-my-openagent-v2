#!/usr/bin/env bash
# ECC QA driver entry point. Sources the throwaway sandbox, then runs the case
# matrix against the plugin built in this tree.
#
#   bash script/qa/ecc-qa/run.sh                 # local run (opencode on PATH)
#   bash script/qa/ecc-qa/run.sh --docker omo-qa # same matrix inside a container image
#   bash script/qa/ecc-qa/run.sh --out <dir>     # override the evidence directory
#   bash script/qa/ecc-qa/run.sh --case <slug>   # run one case (batched runs, CI shards)
#
# Evidence is written under .omo/evidence/ (gitignored) and never committed.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
DATE_STAMP="$(date +%Y%m%d)"
OUT_DIR="$REPO_ROOT/.omo/evidence/$DATE_STAMP-ecc-qa"
DOCKER_IMAGE=""
CASE_SLUG=""
CONTAINER_REPO="/workspaces/omo"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --docker)
      DOCKER_IMAGE="${2:-}"
      [ -n "$DOCKER_IMAGE" ] || { echo "[ecc-qa] --docker needs an image name" >&2; exit 2; }
      shift 2
      ;;
    --case)
      CASE_SLUG="${2:-}"
      [ -n "$CASE_SLUG" ] || { echo "[ecc-qa] --case needs a slug" >&2; exit 2; }
      shift 2
      ;;
    --out)
      OUT_DIR="${2:-}"
      [ -n "$OUT_DIR" ] || { echo "[ecc-qa] --out needs a directory" >&2; exit 2; }
      shift 2
      ;;
    --help | -h)
      sed -n '2,12p' "$0"
      exit 0
      ;;
    *)
      echo "[ecc-qa] unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"

if [ ! -f "$REPO_ROOT/dist/index.js" ]; then
  echo "[ecc-qa] dist/index.js is missing; run: bun install && bun run build" >&2
  exit 2
fi

# Fail closed on a stale or empty dist before any case: the probe asserts this
# too, but rebuilding here (where bun exists) beats failing inside the matrix.
dist_is_fresh() {
  [ -f "$REPO_ROOT/dist/index.js" ] || return 1
  for kind in ecc-agents ecc-skills ecc-commands ecc-rules; do
    [ -n "$(ls -A "$REPO_ROOT/dist/$kind" 2>/dev/null)" ] || return 1
  done
  [ -z "$(find "$REPO_ROOT/packages/omo-opencode/src" -newer "$REPO_ROOT/dist/index.js" -print -quit 2>/dev/null)" ] || return 1
  return 0
}

if ! dist_is_fresh; then
  echo "[ecc-qa] dist is stale or empty; rebuilding with the pinned toolchain" >&2
  (cd "$REPO_ROOT" && bunx bun@1.4.2 run build) || { echo "[ecc-qa] rebuild failed" >&2; exit 2; }
  dist_is_fresh || { echo "[ecc-qa] dist is still stale after the rebuild; refusing to run" >&2; exit 2; }
fi

# Per-run Basic-auth password for `opencode serve`, enforced on both hosts and
# sent by the probe. Only the fact that auth was enforced reaches the
# evidence; never the secret. `-e NAME` (no value) forwards it into the
# container without exposing the value in the process list.
if [ -z "${OPENCODE_SERVER_PASSWORD:-}" ]; then
  ECC_QA_PASSWORD="$(node -e 'console.log("ecc-qa-" + require("crypto").randomBytes(16).toString("hex"))')"
  export OPENCODE_SERVER_PASSWORD="$ECC_QA_PASSWORD"
fi

# The session-isolation proof: the probe must leave the host database untouched.
host_session_count() {
  command -v bun >/dev/null 2>&1 || { echo "unavailable"; return; }
  bun -e 'import { Database } from "bun:sqlite"; import { homedir } from "node:os"; import { join } from "node:path"; const path = process.env.XDG_DATA_HOME_HOST ?? join(homedir(), ".local", "share", "opencode", "opencode.db"); try { const db = new Database(path, { readonly: true }); console.log(db.query("SELECT count(*) AS n FROM session").get().n); } catch { console.log("unavailable"); }' 2>/dev/null || echo "unavailable"
}

sessions_before="$(host_session_count)"

# A Windows checkout can carry CRLF in qa-sandbox.sh, which makes the container
# shell fail on every line. Source a de-CRLF'd copy instead. It lives in the
# evidence dir because that is gitignored, and the driver needs no .env
# credentials (the probe talks to its own fake provider).
SANDBOX_HELPER="$OUT_DIR/.qa-sandbox.sh"
tr -d '\r' < "$REPO_ROOT/script/agent/qa-sandbox.sh" > "$SANDBOX_HELPER"

# opencode installs the fake provider's npm runtime into the config home on every
# fresh sandbox (~64 MB, 26 packages), so a sharded run paid it once per case. The
# config home is shared here, which makes it a once-per-machine cost; sessions still
# live in the per-run XDG_DATA_HOME, so the isolation proof is unchanged.
# Shared config home: the fake provider npm runtime installs once here instead
# of once per case. The probe writes opencode.json via OMO_ECC_CONFIG_HOME and
# the server resolves it via XDG_CONFIG_HOME, so both variables must point at
# this directory (XDG_DATA_HOME stays per-run: session isolation is unchanged).
CONFIG_ROOT="$REPO_ROOT/.omo/ecc-config-home"
mkdir -p "$CONFIG_ROOT"

# The plugin compiles against @opencode-ai/plugin; a host older than that API wedges
# while loading ANY plugin (verified on 1.17.7 with a four-line plugin), which reads
# exactly like a product failure. Fail closed instead.
declared_plugin_version() {
  node -e 'const p = require(process.argv[1]); const v = (p.dependencies ?? {})["@opencode-ai/plugin"] ?? (p.devDependencies ?? {})["@opencode-ai/plugin"] ?? ""; console.log(String(v).trim())' "$REPO_ROOT/package.json" 2>/dev/null
}

check_host_version() {
  host_version="$1"
  want="$(declared_plugin_version)"
  if [ -z "$host_version" ] || [ -z "$want" ]; then return 0; fi
  lowest="$(printf '%s\n%s\n' "$host_version" "$want" | sort -V | head -1)"
  if [ "$lowest" != "$want" ]; then
    echo "[ecc-qa] FAIL host opencode $host_version is older than @opencode-ai/plugin $want" >&2
    echo "[ecc-qa]      that host wedges while loading any plugin; use an image whose opencode is >= $want" >&2
    return 1
  fi
  echo "[ecc-qa] host opencode $host_version satisfies @opencode-ai/plugin $want"
  return 0
}

if [ -n "$DOCKER_IMAGE" ]; then
  echo "[ecc-qa] running the matrix inside $DOCKER_IMAGE"
  container_host_version="$(MSYS2_ARG_CONV_EXCL='*' docker run --rm "$DOCKER_IMAGE" opencode --version 2>/dev/null | tr -d '\r' | tail -1)"
  container_major="$(printf '%s' "$container_host_version" | sed -n 's/^[^0-9]*\([0-9][0-9]*\)\..*/\1/p')"
  if [ "$container_major" = "1" ] && [ "$DOCKER_IMAGE" = "omo-qa-1177" ]; then
    echo "[ecc-qa] control-mode: pinned image $DOCKER_IMAGE carries opencode $container_host_version on the v1 path;" >&2
    echo "[ecc-qa] control-mode: the >= $(declared_plugin_version) floor guards the v2 path only, proceeding without it" >&2
  else
    check_host_version "$container_host_version" || exit 1
  fi
  MSYS2_ARG_CONV_EXCL='*' docker run --rm \
    -v "$REPO_ROOT:$CONTAINER_REPO" \
    -v "$OUT_DIR:/qa-out" \
    -v "$CONFIG_ROOT:/qa-config" \
    -e OMO_ECC_CONFIG_HOME=/qa-config \
    -e OPENCODE_SERVER_PASSWORD \
    "$DOCKER_IMAGE" \
    bash -lc "cd $CONTAINER_REPO && set -a && . /qa-out/.qa-sandbox.sh >/dev/null && set +a && export XDG_CONFIG_HOME=/qa-config && node script/qa/ecc-qa/probe.mjs --repo $CONTAINER_REPO --out /qa-out --assert --docker $DOCKER_IMAGE${CASE_SLUG:+ --case $CASE_SLUG}"
  status=$?
else
  echo "[ecc-qa] running the matrix in a local sandbox"
  # shellcheck disable=SC1091
  check_host_version "$(opencode --version 2>/dev/null | tr -d '\r' | tail -1)" || exit 1
  set -a
  . "$SANDBOX_HELPER" >/dev/null
  set +a
  export OMO_ECC_CONFIG_HOME="$CONFIG_ROOT"
  export XDG_CONFIG_HOME="$CONFIG_ROOT"
  node "$REPO_ROOT/script/qa/ecc-qa/probe.mjs" --repo "$REPO_ROOT" --out "$OUT_DIR" --assert ${CASE_SLUG:+--case $CASE_SLUG}
  status=$?
fi

sessions_after="$(host_session_count)"
printf '[ecc-qa] host sessions before=%s after=%s\n' "$sessions_before" "$sessions_after"
printf '{"hostSessionsBefore":"%s","hostSessionsAfter":"%s"}\n' "$sessions_before" "$sessions_after" > "$OUT_DIR/host-session-isolation.json"

if [ "$sessions_before" != "$sessions_after" ]; then
  echo "[ecc-qa] FAIL host session count changed; the sandbox leaked" >&2
  status=1
fi

if [ -f "$OUT_DIR/ecc-qa.json" ]; then
  printf '[ecc-qa] report: %s\n' "$OUT_DIR/ecc-qa.json"
fi
exit "$status"
