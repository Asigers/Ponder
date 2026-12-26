import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { available, sandbox } from "../server/compute.js";
test(
  "隔离计算可复算、无密钥、拒绝越界读写和网络",
  { skip: !available },
  (ctx) => {
    const dir = mkdtempSync(join(tmpdir(), "ponder-calc-"));
    ctx.after(() => rmSync(dir, { recursive: true, force: true }));
    const work = mkdtempSync(join(dir, "work-"));
    writeFileSync(join(dir, "secret"), "private");
    const x = sandbox({
      cwd: work,
      command: `python - <<'PY'
import socket,os
import numpy,pandas,scipy,duckdb,matplotlib
assert not any("KEY" in k for k in os.environ)
for action in [lambda: open("../../secret"),lambda: open("../research.json","w"),lambda: socket.create_connection(("127.0.0.1",4321))]:
    try: action()
    except PermissionError: pass
    else: raise AssertionError("isolation failed")
print(numpy.sum([12,23]))
PY`,
    });
    const y = spawnSync("/bin/bash", ["-c", x.command], {
      ...x,
      encoding: "utf8",
      timeout: 60000,
    });
    assert.equal(y.status, 0, y.stderr);
    assert.equal(y.stdout.trim(), "35");
  },
);
