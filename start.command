#!/bin/bash
# Double-click this file (or run ./start.command) to launch Barrierless in your browser.
cd "$(dirname "$0")"
PORT=5173
echo "Barrierless running at http://localhost:$PORT  (Ctrl+C to stop)"
( sleep 1; open "http://localhost:$PORT" 2>/dev/null || xdg-open "http://localhost:$PORT" ) &
python3 -m http.server "$PORT" --bind 127.0.0.1
