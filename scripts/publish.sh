#!/bin/sh
# Publish: stamp web/version.json (web/loader.js reads it uncached on every page load, so every device runs this exact
# version right after GitHub Pages publishes it), commit everything, push.
# usage: sh scripts/publish.sh "commit message"
cd "$(dirname "$0")/.." || exit 1
printf '{"v":"%s"}\n' "$(date -u +%Y%m%d%H%M%S)" > web/version.json
git add -A
git commit -q -m "$1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q
git log --oneline -1
