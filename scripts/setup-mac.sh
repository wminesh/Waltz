#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PLIST_DIR="$HOME/Library/LaunchAgents"
LOG_DIR="$HOME/Library/Logs"
PLIST_PATH="$PLIST_DIR/com.waltz.app.plist"
PORT="${PORT:-3000}"
USER_UID="$(id -u)"

xml_escape() {
  local s="$1"
  s="${s//&/&amp;}"
  s="${s//</&lt;}"
  s="${s//>/&gt;}"
  s="${s//\"/&quot;}"
  s="${s//\'/&apos;}"
  printf '%s' "$s"
}

NPM_BIN="$(command -v npm || true)"
if [[ -z "$NPM_BIN" ]]; then
  echo "Error: npm not found in PATH. Please install Node.js first." >&2
  exit 1
fi
NODE_DIR="$(dirname "$NPM_BIN")"

echo "==> Installing dependencies & building Waltz in $APP_DIR..."
cd "$APP_DIR"
if [[ -f package-lock.json ]]; then
  npm ci
else
  npm install
fi
npm run build

mkdir -p "$PLIST_DIR" "$LOG_DIR"

APP_DIR_XML="$(xml_escape "$APP_DIR")"
NODE_DIR_XML="$(xml_escape "$NODE_DIR")"
NPM_BIN_XML="$(xml_escape "$NPM_BIN")"
PORT_XML="$(xml_escape "$PORT")"
OUT_LOG_XML="$(xml_escape "$LOG_DIR/waltz.out.log")"
ERR_LOG_XML="$(xml_escape "$LOG_DIR/waltz.err.log")"

echo "==> Writing LaunchAgent to $PLIST_PATH..."
cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.waltz.app</string>
  <key>WorkingDirectory</key>
  <string>$APP_DIR_XML</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$NODE_DIR_XML:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>PORT</key>
    <string>$PORT_XML</string>
  </dict>
  <key>ProgramArguments</key>
  <array>
    <string>$NPM_BIN_XML</string>
    <string>run</string>
    <string>start</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$OUT_LOG_XML</string>
  <key>StandardErrorPath</key>
  <string>$ERR_LOG_XML</string>
</dict>
</plist>
EOF

echo "==> Starting Waltz background service (auto-launches on login)..."
launchctl bootout "gui/$USER_UID/com.waltz.app" 2>/dev/null || launchctl unload "$PLIST_PATH" 2>/dev/null || true
if ! launchctl bootstrap "gui/$USER_UID" "$PLIST_PATH" 2>/dev/null; then
  launchctl load -w "$PLIST_PATH"
fi

echo ""
echo "Waltz is installed and running at: http://localhost:$PORT"
echo "Logs: $LOG_DIR/waltz.out.log and $LOG_DIR/waltz.err.log"
echo "To stop auto-launch later: launchctl bootout \"gui/$USER_UID/com.waltz.app\""
