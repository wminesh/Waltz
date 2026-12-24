#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$ROOT_DIR/app"
PORT="${PORT:-3000}"
URL="http://localhost:$PORT"

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  # shellcheck disable=SC1091
  source "$HOME/.nvm/nvm.sh"
fi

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

if [[ ! -f .next/BUILD_ID ]]; then
  echo "==> Building Waltz..."
  npm run build
fi

if lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "==> Waltz is already running at $URL"
  open "$URL"
  exit 0
fi

echo "==> Starting Waltz at $URL..."
(
  for _ in {1..30}; do
    if curl -sSf "$URL" >/dev/null 2>&1; then
      open "$URL"
      exit 0
    fi
    sleep 0.5
  done
  open "$URL"
) &

exec npm run start
