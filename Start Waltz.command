#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$ROOT_DIR/app"
PORT="${PORT:-3000}"
URL="http://localhost:$PORT"

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/sbin:$PATH"
trap 'rc=$?; echo ""; echo "Error: Waltz failed to start (exit code $rc)."; read -r -p "Press Enter to close..."' ERR
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  set +u
  # shellcheck disable=SC1091
  source "$HOME/.nvm/nvm.sh"
  set -u
fi

open_browser() {
  local target_url="$1"
  if [[ -d "/Applications/Google Chrome.app" ]]; then
    open -a "Google Chrome" "$target_url"
  else
    open "$target_url"
  fi
}

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: Node.js / npm was not found in PATH."
  echo "Please install Node.js and try again."
  read -r -p "Press Enter to close..."
  exit 1
fi

cd "$APP_DIR"

if [[ ! -d node_modules ]]; then
  echo "==> Installing dependencies..."
  if [[ -f package-lock.json ]]; then
    npm ci
  else
    npm install
  fi
fi

BUILD_ID_FILE=".next/BUILD_ID"
BUILD_SHA_FILE=".next/BUILD_GIT_SHA"
CURRENT_SHA=""
if command -v git >/dev/null 2>&1 && git -C "$ROOT_DIR" rev-parse HEAD >/dev/null 2>&1; then
  CURRENT_SHA="$(git -C "$ROOT_DIR" rev-parse HEAD)"
fi

NEEDS_BUILD=false
if [[ ! -f "$BUILD_ID_FILE" ]]; then
  NEEDS_BUILD=true
elif [[ -n "$CURRENT_SHA" ]] && [[ "$(cat "$BUILD_SHA_FILE" 2>/dev/null || true)" != "$CURRENT_SHA" ]]; then
  NEEDS_BUILD=true
elif [[ -n "$(find src -type f -newer "$BUILD_ID_FILE" -print -quit 2>/dev/null)" ]] || [[ package.json -nt "$BUILD_ID_FILE" ]]; then
  NEEDS_BUILD=true
fi

if [[ "$NEEDS_BUILD" == true ]]; then
  EXISTING_PIDS="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)"
  if [[ -n "$EXISTING_PIDS" ]]; then
    echo "==> Stopping previous Waltz server on port $PORT..."
    echo "$EXISTING_PIDS" | xargs kill 2>/dev/null || true
    for _ in {1..10}; do
      if ! lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
        break
      fi
      sleep 0.3
    done
    if lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
      lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null || true
      sleep 0.5
    fi
  fi

  echo "==> Building Waltz..."
  npm run build
  if [[ -n "$CURRENT_SHA" ]]; then
    printf '%s\n' "$CURRENT_SHA" > "$BUILD_SHA_FILE"
  fi
fi

if lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "==> Waltz is already running at $URL"
  open_browser "$URL"
  exit 0
fi

echo "==> Starting Waltz at $URL..."
(
  for _ in {1..30}; do
    if curl -sSf "$URL" >/dev/null 2>&1; then
      open_browser "$URL"
      exit 0
    fi
    sleep 0.5
  done
  open_browser "$URL"
) &

exec npm run start
