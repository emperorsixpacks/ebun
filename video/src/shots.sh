#!/usr/bin/env bash
# Screenshots of the live Ebun Stocks site for the update video: bash src/shots.sh [site-url]
set -e
SITE="${1:-https://ebun-stocks.onrender.com}"
OUT="$(dirname "$0")/../public/update"
mkdir -p "$OUT"
shot() { google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --virtual-time-budget=9000 --window-size="$3" --screenshot="$OUT/$1.png" "$SITE$2" >/dev/null 2>&1; }
shot dashboard "/" 1280,1500
shot stock "/s/tslax" 1280,2900
