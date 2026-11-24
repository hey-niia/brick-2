#!/bin/sh
# Start Brick in the background whenever you log in, and keep it running.
#   sh scripts/autostart.sh          install (or update) and start now
#   sh scripts/autostart.sh remove   stop and remove
# Logs: ~/Library/Logs/Brick.log
set -e
LABEL=com.brick.app
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node)"
DOMAIN="gui/$(id -u)"

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true

if [ "$1" = "remove" ]; then
  rm -f "$PLIST"
  echo "Brick will no longer start by itself."
  exit 0
fi

[ -d "$DIR/dist" ] || (cd "$DIR" && npm run build)
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$DIR/server/index.js</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key><dict><key>API_PORT</key><string>5179</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/Brick.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/Brick.log</string>
</dict>
</plist>
PLIST
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "Brick starts with your Mac now: http://localhost:5179"
