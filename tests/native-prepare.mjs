// The macOS sandbox needs a real virtual environment under the control root.
import "./prepare-control.js";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import assert from "node:assert/strict";
const dest = ".ponder-eval/native-control";
fs.mkdirSync(dest, { recursive: true });
for (const name of ["server", "shared", "docs"]) {
  const path = join(dest, name);
  if (!fs.existsSync(path))
    fs.cpSync(join(".ponder-eval/decision-control", name), path, {
      recursive: true,
    });
}
const env = join(dest, ".compute");
if (!fs.existsSync(env)) execFileSync("cp", ["-cR", ".compute", env]);
assert(!fs.lstatSync(env).isSymbolicLink());
const { sandbox } =
  await import("../.ponder-eval/native-control/server/compute.js");
const spec = sandbox({
  cwd: dest,
  command: 'python -c "import numpy; print(numpy.__version__)"',
});
console.log(
  execFileSync("/bin/bash", ["-c", spec.command], {
    env: spec.env,
    cwd: spec.cwd,
    encoding: "utf8",
  }),
);
