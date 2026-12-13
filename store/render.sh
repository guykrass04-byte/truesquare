#!/usr/bin/env bash
# Renders the Chrome Web Store images from the demo pages and the current dist/ build.
# Run from the repo root after `bun run build`: bash store/render.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PROFILE="$(mktemp -d)"; trap 'rm -rf "$PROFILE"' EXIT
chrome() { google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
  --user-data-dir="$PROFILE" --virtual-time-budget=3000 --allow-file-access-from-files "$@" >/dev/null 2>&1; }
enc() { bun -e 'console.log(encodeURIComponent(process.argv[1]))' "$1"; }
mkdir -p store/raw
# 1. Raw captures of the real panel on the demo pages
chrome --window-size=1280,800 --screenshot="$PWD/store/raw/s1-panel.png"   "file://$PWD/demo/index.html"
chrome --window-size=1280,800 --screenshot="$PWD/store/raw/s2-columns.png" "file://$PWD/demo/index.html?cols"
chrome --window-size=1280,800 --screenshot="$PWD/store/raw/s3-paged.png"   "file://$PWD/demo/paged.html"
chrome --window-size=1280,800 --force-dark-mode --blink-settings=preferredColorScheme=0 \
  --screenshot="$PWD/store/raw/s4-dark.png" "file://$PWD/demo/index.html"
# 2. Composed 1280x800 store screenshots
shot() { chrome --window-size=1280,800 --screenshot="$PWD/store/$1" \
  "file://$PWD/store/compose/shot.html?img=../raw/$2&h=$(enc "$3")&s=$(enc "$4")"; }
shot screenshot-1.png s1-panel.png   "Copy any table. Free, no row limit." \
  "Click the icon, pick a table, and copy it for Excel or Sheets, or as CSV, Markdown or HTML."
shot screenshot-2.png s2-columns.png "Pick and reorder columns first." \
  "Preview the rows, untick the columns you don't need, and every copy and download follows."
shot screenshot-3.png s3-paged.png   "No silent partial exports." \
  "On a paged table, TrueSquare tells you only this page is included, so you know what you got."
shot screenshot-4.png s4-dark.png    "Nothing leaves the page." \
  "No account, no tracking, no network calls. It runs only when you click it, in light or dark mode."
# 3. Small promo tile
chrome --window-size=440,280 --screenshot="$PWD/store/promo-440x280.png" "file://$PWD/store/compose/promo.html"
ls -la store/*.png
