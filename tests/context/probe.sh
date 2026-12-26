#!/bin/bash
set -eu
export WIRE_MODE="$1"
export WIRE_EXT="$PWD/tests/context/probe.mjs"
folder="$PWD/.ponder-eval/wire/$1$2"
mkdir -p "$folder"
sed 's/noExtensions: true,/noExtensions: true, extensionFactories:[(await import(process.env.WIRE_EXT)).default],/' tests/pi-continue.mjs >"$folder/continue.mjs"
chmod +x "$folder/continue.mjs"
sed 's|resolve("tests/pi-continue.mjs")|resolve(folder,"continue.mjs")|' tests/native-trial.mjs >"$folder/trial.mjs"
export NODE_OPTIONS="--import=$PWD/tests/context/trace.mjs" PONDER_WORLDS=1
node "$folder/trial.mjs" "$folder" new prior
