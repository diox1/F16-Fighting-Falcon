#!/bin/sh
# Renders logo.html with a throwaway Chrome profile. Needs Chrome, cwebp and sips.
set -e
cd "$(dirname "$0")"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
C="${CHROME_BIN:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
shot(){ "$C" --headless=new --no-first-run --disable-sync --disable-background-networking --allow-file-access-from-files --user-data-dir="$T/p" --default-background-color=00000000 --force-device-scale-factor=1 --virtual-time-budget=3000 --window-size="$2" --screenshot="$T/$3" "file://$PWD/logo.html$1" >/dev/null 2>&1; }
shot '' 1500,500 logo.png; shot '#icon' 512,512 icon.png
cwebp -quiet -q 88 -alpha_q 95 "$T/logo.png" -o ../../dist/logo.webp
cp "$T/icon.png" ../../dist/icon-512.png
sips -z 192 192 "$T/icon.png" --out ../../dist/icon-192.png >/dev/null
sips -z 180 180 "$T/icon.png" --out ../../dist/apple-touch-icon.png >/dev/null
