#!/bin/bash
set -eu
root=.ponder-eval/revision
if [[ ! -d "$root/A" ]]; then
 mkdir -p "$root/A/docs"
 cp -R server shared package.json "$root/A/"
 cp docs/requirements.md "$root/A/docs/"
 patch -p1 -d "$root/A" <tests/revision/baseline.patch
fi
(cd "$root/A" && shasum -a 256 -c ../../../tests/revision/baseline.sha >/dev/null)
if [[ ! -d "$root/A/.compute" ]];then cp -cR .compute "$root/A/.compute";fi
for arm in B C D E;do
 dir="$root/$arm"
 mkdir -p "$dir/docs"
 cp -R server shared package.json "$dir/"
 cp docs/requirements.md "$dir/docs/"
 if [[ ! -d "$dir/.compute" ]];then cp -cR .compute "$dir/.compute";fi
 node --input-type=module - "$dir/server/revision.js" "$arm" <<'JS'
import fs from 'node:fs';
const [f,a]=process.argv.slice(2),source=fs.readFileSync(f,'utf8');
const settings={projection:'BE'.includes(a),beliefs:'CE'.includes(a),semantics:'DE'.includes(a)};
const out=source.replace(/export const features\s*=\s*\{[^}]+\};/,'export const features='+JSON.stringify(settings)+';');
if(!out.includes(JSON.stringify(settings)))throw Error('flag mismatch');
fs.writeFileSync(f,out);
JS
done
