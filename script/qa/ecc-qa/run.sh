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

if [ -n "$DOCKER_IMAGE" ]; then
  echo "[ecc-qa] running the matrix inside $DOCKER_IMAGE"
  MSYS2_ARG_CONV_EXCL='*' docker run --rm \
    -v "$REPO_ROOT:$CONTAINER_REPO" \
    -v "$OUT_DIR:/qa-out" \
    "$DOCKER_IMAGE" \
    bash -lc "cd $CONTAINER_REPO && set -a && . /qa-out/.qa-sandbox.sh >/dev/null && set +a && node script/qa/ecc-qa/probe.mjs --repo $CONTAINER_REPO --out /qa-out --assert${CASE_SLUG:+ --case $CASE_SLUG}"
  status=$?
else
  echo "[ecc-qa] running the matrix in a local sandbox"
  # shellcheck disable=SC1091
  set -a
  . "$SANDBOX_HELPER" >/dev/null
  set +a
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
