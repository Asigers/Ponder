#!/bin/zsh
set -e
cd "${0:A:h}"
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  source "$HOME/.nvm/nvm.sh"
fi
port="${PORT:-4321}"
url="http://127.0.0.1:$port"
if curl --silent --fail "$url/api" >/dev/null; then
  open "$url"
  exit
fi
if [[ ! -d node_modules ]]; then npm ci; fi
npm run build
( for i in {1..50}; do
    if curl --silent --fail "$url/api" >/dev/null; then open "$url"; break; fi
    sleep 0.2
  done ) &
exec node server/main.js
