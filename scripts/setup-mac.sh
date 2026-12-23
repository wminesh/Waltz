#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PLIST_DIR="$HOME/Library/LaunchAgents"
PLIST_PATH="$PLIST_DIR/com.waltz.app.plist"
PORT="${PORT:-3000}"

NPM_BIN="$(command -v npm || true)"
if [[ -z "$NPM_BIN" ]]; then
  echo "Error: npm not found in PATH. Please install Node.js first." >&2
  exit 1
fi
NODE_DIR="$(dirname "$NPM_BIN")"

echo "==> Installing dependencies & building Waltz in $APP_DIR..."
cd "$APP_DIR"
npm install
npm run build

mkdir -p "$PLIST_DIR"

echo "==> Writing LaunchAgent to $PLIST_PATH..."
cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.waltz.app</string>
  <key>WorkingDirectory</key>
  <string>$APP_DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>PORT</key>
    <string>$PORT</string>
  </dict>
  <key>ProgramArguments</key>
  <array>
    <string>$NPM_BIN</string>
    <string>run</string>
    <string>start</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/waltz.out.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/waltz.err.log</string>
</dict>
</plist>
EOF

echo "==> Starting Waltz background service (auto-launches on login)..."
launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl load -w "$PLIST_PATH"

echo ""
echo "Waltz is installed and running at: http://localhost:$PORT"
echo "Logs: /tmp/waltz.out.log and /tmp/waltz.err.log"
echo "To stop auto-launch later: launchctl unload \"$PLIST_PATH\""
