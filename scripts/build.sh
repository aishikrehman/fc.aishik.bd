#!/bin/sh
# Packs the extension: dist/dss-helper-<version>.zip — the same file works as a Chrome zip (load unpacked after
# unzipping, or upload to the Chrome Web Store) and as a Firefox add-on (.xpi = the same zip).
# usage: sh scripts/build.sh
set -e
cd "$(dirname "$0")/.."
# BUILD=<n> (the workflow's run number) adds a third part to the version: 6.0 → 6.0.<n>, so every build is newer
V=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' manifest.json | head -1)
[ -n "$BUILD" ] && V="$V.$BUILD"
mkdir -p dist
OUT="$PWD/dist/dss-helper-$V.zip"
rm -f "$OUT"
TMP=$(mktemp -d)
cp -r manifest.json bg.js launch.js everify.js content.js newtab.js styles.css web khana lib "$TMP/"
sed -i "0,/\"version\": *\"[^\"]*\"/s//\"version\": \"$V\"/" "$TMP/manifest.json"
(cd "$TMP" && zip -qr -X -D "$OUT" . -x '*.DS_Store')
rm -rf "$TMP"
cp "$OUT" "dist/dss-helper-$V.xpi"
echo "$OUT"
