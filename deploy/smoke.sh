#!/usr/bin/env bash
# Check that a deployed module answers from the internet: DNS, TLS, ingress,
# web pod and API pod. Read-only, no credentials.
#   deploy/smoke.sh twitch.rawtoh.io
set -euo pipefail
host=${1:?usage: smoke.sh <module host>}

# check <url> <expected status> <text expected in the body>; retried for ~1 min
check() {
  local out
  for _ in $(seq 12); do
    out=$(curl -sS -m 10 -w '\n%{http_code}' "$1" 2>&1) || true
    if [ "${out##*$'\n'}" = "$2" ] && [[ $out == *"$3"* ]]; then
      echo "ok   $1"
      return
    fi
    sleep "${SMOKE_DELAY:-5}"
  done
  echo "::error::$1: expected $2 with '$3', got: ${out: -300}"
  return 1
}

check "https://$host/" 200 '<div id='
check "https://$host/api/auth/me" 200 '"user":'
