#!/bin/bash
# Double-click this file (or run ./start.command) to launch Barrierless in your browser.
cd "$(dirname "$0")"
PORT=5173
if ! command -v node >/dev/null; then echo "Barrierless needs Node.js: https://nodejs.org"; exit 1; fi
[ -d node_modules/@anthropic-ai/sdk ] || npm install --no-fund --no-audit
echo "Barrierless running at http://localhost:$PORT  (Ctrl+C to stop)"
( sleep 1; open "http://localhost:$PORT" 2>/dev/null || xdg-open "http://localhost:$PORT" ) &
node tools/server.mjs "$PORT"
