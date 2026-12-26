#!/bin/bash
set -eu
if [[ "$1" == prior ]];then
 for rep in 1 2; do for arm in A B C D E;do
 bash tests/revision/trial.sh "$arm" "$rep" prior &
 done;wait;done
else
 for arm in A E;do for key in fertility plants orbit;do
 bash tests/revision/trial.sh "$arm" 1 "$key" &
 done;done;wait
fi
