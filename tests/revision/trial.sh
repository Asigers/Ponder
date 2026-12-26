#!/bin/bash
set -eu
base="$PWD/.ponder-eval/revision"
export PONDER_WORLDS=1 TRIAL_MODEL=volcengine-coding-plan/deepseek-v4.1-flash-economy
export NODE_OPTIONS="--import=$PWD/tests/revision/trace.mjs"
arm=$1; rep=$2; key=$3
folder="$base/runs/$arm$rep"
mkdir -p "$folder"
sed -e "s|tests/world-questions.json|tests/revision/questions.json|" -e "/^const { engine }/i\\
process.chdir(resolve('.ponder-eval/revision/$arm'));
" tests/native-trial.mjs >"$folder/$key.mjs"
node "$folder/$key.mjs" "$folder" new "$key"
