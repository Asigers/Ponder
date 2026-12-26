#!/bin/bash
set -eu
export VERSION=$1 NODE_OPTIONS="--import=$PWD/tests/timing/trace.mjs"
export TRIAL_MODEL=volcengine-coding-plan/deepseek-v4.1-flash-economy
if [[ $2 == L ]];then export TRIAL_MODEL=volcengine-coding-plan/glm-5.4;fi
if [[ $2 == G ]];then export TRIAL_MODEL=openai/gpt-6-luna;fi
d=$PWD/.ponder-eval/timing/$1$2$3
mkdir -p "$d"
node tests/timing/trial.mjs "$d" new "$4" >"$d/$4.log" 2>&1
