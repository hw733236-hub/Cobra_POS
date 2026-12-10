#!/bin/bash
# Step 2 on macOS  - start Cobra POS and open the browser. Close the window to stop it.
set -euo pipefail

cd "$(dirname "$0")/../../.."
ROOT="$(pwd)"
PORT="$(grep -E '^PORT=' "$ROOT/server/.env" 2>/dev/null | head -n1 | sed -E 's/^[^=]*=?//' || true)"
PORT="${PORT:-3000}"

if [ ! -f "$ROOT/server/dist/main.js" ]; then
  echo "   dist/main.js is missing  - run install.command first."
  read -r -p "   Press Enter to close." _
  exit 1
fi

printf '\n  Starting Cobra POS on http://localhost:%s\n' "$PORT"
printf '  Close this window to stop the server.\n\n'

( sleep 4; open "http://localhost:$PORT" ) &
cd "$ROOT/server"
exec node dist/main.js