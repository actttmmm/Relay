#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.npm-global/bin"
if ! command -v node >/dev/null; then
  echo "Install Node.js 26.13.1 or later, or run this script from a terminal with Node configured."
  exit 1
fi
if [[ -f dist/index.html && ! -d src ]]; then
  export RELAY_PACKAGED=1
elif [[ ! -d node_modules ]]; then
  npm ci
fi
exec node start.mjs
