#!/bin/bash
set -eu
base=.ponder-eval/worlds
control=$base/control
if [[ ! -d "$control" ]]; then
 mkdir -p "$control/docs"
 cp -R server shared package.json "$control/"
 cp docs/requirements.md "$control/docs/"
 patch -d "$control" -p1 < tests/world-control.patch
fi
cp tests/world-control.sha "$base/control.sha"
(cd "$control" && shasum -a 256 -c ../control.sha)
if [[ ! -d "$control/.compute" ]]; then cp -cR .compute "$control/.compute"; fi
