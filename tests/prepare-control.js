import { prepare } from "./model-prepare.mjs";
// Reconstruct the original server outside the active worktree and verify every module.
import fs from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const root = resolve(".ponder-eval/decision-control");
const sums = JSON.parse(fs.readFileSync("tests/control-sha256.json"));
if (!fs.existsSync(root)) {
  fs.mkdirSync(join(root, "docs"), { recursive: true });
  fs.mkdirSync(join(root, "server"));
  for (const file of Object.keys(sums))
    fs.copyFileSync(join(prepare(), file), join(root, file));
  fs.cpSync("shared", join(root, "shared"), { recursive: true });
  fs.copyFileSync("docs/requirements.md", join(root, "docs/requirements.md"));
  fs.symlinkSync(resolve(".compute"), join(root, ".compute"));
  execFileSync("patch", ["-p1", "-i", resolve("tests/control.patch")], {
    cwd: root,
  });
}
for (const [file, hash] of Object.entries(sums))
  assert.equal(
    createHash("sha256")
      .update(fs.readFileSync(join(root, file)))
      .digest("hex"),
    hash,
    file,
  );
console.log("原版模块已核对", Object.keys(sums).length);
