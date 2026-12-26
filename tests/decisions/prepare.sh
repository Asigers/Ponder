#!/bin/bash
set -eu
base=.ponder-eval/decisions
mkdir -p "$base"
if [[ ! -d $base/O ]];then
 mkdir -p "$base/O/docs"
 cp -R server shared package.json "$base/O"
 cp docs/requirements.md "$base/O/docs"
 patch -E -d "$base/O" -p1 < tests/decisions/old.patch
 cp -cR .compute "$base/O/.compute"
fi
(cd "$base/O"; shasum -a 256 -c ../../../tests/decisions/old.sha >/dev/null)
if [[ ! -d $base/P ]];then
 cp -cR "$base/O" "$base/P"
 python3 - <<'PY'
from pathlib import Path
p=Path('.ponder-eval/decisions/P/server/guard.ts')
s=p.read_text()
a=s.index('    const snapshot = adaptive')
b=s.index('    // Keep the changing clock',a)
s=s[:a]+'    const snapshot = null; const messages=e.messages.slice();\n'+s[b:]
a=s.index('    if (\n      adaptive &&\n      ["write", "edit"]')
b=s.index('    if (\n      e.toolName !== "write"',a)
p.write_text(s[:a]+s[b:])
PY
fi
if [[ ! -d $base/N ]];then
 mkdir -p "$base/N/docs"
 cp -R server shared package.json "$base/N"
 cp docs/requirements.md "$base/N/docs"
 cp -cR .compute "$base/N/.compute"
fi
diff -qr server "$base/N/server"
