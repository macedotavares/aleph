#!/usr/bin/env bash
# Capture the app window in both themes.
#
# Uses the renderer's own compositor via ALEPH_SHOT, not a screen grab, so it
# works with the display asleep or the machine locked.
#
# Usage: scripts/shoot.sh [name] [delay-ms]
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="${1:-shot}"
DELAY="${2:-3000}"
# Optional: JS to run before capturing, e.g. clicking into a view with content.
SETUP="${ALEPH_SHOT_JS:-}"
OUT="${TMPDIR:-/tmp}"
cd "$HERE"
pnpm exec electron-vite build >/dev/null 2>&1
for theme in light dark; do
  ALEPH_SHOT="$OUT/$NAME-$theme.png" ALEPH_SHOT_THEME="$theme" ALEPH_SHOT_DELAY="$DELAY" \
    ALEPH_SHOT_JS="$SETUP" node_modules/.bin/electron . >/dev/null 2>&1 || true
  echo "$OUT/$NAME-$theme.png"
done
