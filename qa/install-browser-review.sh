#!/usr/bin/env bash
# Run from the repository root. Keep flat QA entry points and their helpers together.
set -euo pipefail

work_dir="$1"
mkdir -p "$work_dir"
cp -- qa/*.mjs "$work_dir/"
cd "$work_dir"
npm init -y >/dev/null
npm install --no-save --package-lock=false playwright-core@1.55.1

if command -v google-chrome >/dev/null; then
  chrome_path="$(command -v google-chrome)"
else
  chrome_path="$(command -v chromium)"
fi
printf 'CHROME_PATH=%s\n' "$chrome_path" >> "$GITHUB_ENV"
