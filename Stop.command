#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.npm-global/bin"
if ! command -v node >/dev/null; then
  echo "Install Node.js 26.13.1 or later, or run this script from a terminal with Node configured."
  exit 1
fi
exec node stop.mjs
