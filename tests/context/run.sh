#!/bin/bash
set -eu
export NODE_OPTIONS="--import=$PWD/tests/context/trace.mjs" PONDER_WORLDS=1
node tests/native-trial.mjs ".ponder-eval/wire/$1" new prior
