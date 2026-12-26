#!/bin/bash
set -eu
export PONDER_WORLDS=1
arm=$1
bash tests/world-prepare.sh
for rep in 1 2; do
 if [[ "$rep" == 1 ]]; then export TRIAL_MODEL=volcengine-coding-plan/deepseek-v4.1-flash-economy; else export TRIAL_MODEL=openai/gpt-6-luna; fi
 for key in prior wealth cars wind reserve; do
  folder=.ponder-eval/worlds/run$rep
  if [[ ! -d "$folder/$key/$arm" ]]; then
    node tests/native-trial.mjs "$folder" "$arm" "$key" &
  fi
 done
 wait
done
