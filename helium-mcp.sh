#!/usr/bin/env bash
set -euo pipefail

if [[ -d /home/linuxbrew/.linuxbrew/bin ]]; then
  export PATH="/home/linuxbrew/.linuxbrew/bin:$PATH"
fi

exec npx -y chrome-devtools-mcp@latest --browserUrl="http://127.0.0.1:9222"
