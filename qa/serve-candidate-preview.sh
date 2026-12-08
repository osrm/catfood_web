#!/usr/bin/env bash
# Start the exact candidate's existing Vite build for the later QA steps.
set -euo pipefail

log_file="$1"
npm run preview -- --host 127.0.0.1 > "$log_file" 2>&1 &
for attempt in {1..30}; do
  if curl -fsS http://127.0.0.1:4173/ >/dev/null; then
    exit 0
  fi
  sleep 1
done
cat "$log_file"
exit 1
