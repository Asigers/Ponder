import fs from "node:fs";
import { resolve, dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const files = Object.entries(
  JSON.parse(fs.readFileSync("tests/model-lock.json")),
);
export function prepare(root = resolve(".ponder-eval/model-control")) {
  if (!fs.existsSync(root)) {
    for (const [name] of files) {
      if (name.startsWith("tests/")) continue;
      fs.mkdirSync(dirname(join(root, name)), { recursive: true });
      fs.copyFileSync(name, join(root, name));
    }
    execFileSync("patch", ["-p1", "-i", resolve("tests/model-control.patch")], {
      cwd: root,
    });
  }
  for (const [file, digest] of files)
    assert.equal(
      createHash("sha256")
        .update(
          fs.readFileSync(file.startsWith("tests/") ? file : join(root, file)),
        )
        .digest("hex"),
      digest,
      file,
    );
  return root;
}
const root = prepare();
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("tests/model-prepare.mjs")
) {
  const env = join(root, ".compute");
  if (!fs.existsSync(env)) execFileSync("cp", ["-cR", ".compute", env]);
  assert(!fs.lstatSync(env).isSymbolicLink());
  console.log("对照模块与题目哈希通过");
}
