#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/opt/hackathon-tools/bin:$PATH"
NODE_BIN="${NODE_BIN:-$(command -v node)}"
exec "$NODE_BIN" scripts/ai_server.mjs
