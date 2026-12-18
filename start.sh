#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/Users/mac/.local/opt/hackathon-tools/bin:$PATH"
exec /Users/mac/.local/opt/hackathon-tools/bin/node scripts/ai_server.mjs
