// Verifies the exported public evidence without Pi credentials or private session logs.
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const read = (f) =>
  fs.readFileSync(
    new URL("../../docs/acceptance/diagnose/" + f, import.meta.url),
    "utf8",
  );
const hash = (s) => createHash("sha256").update(s).digest("hex");
const { rows, invalid } = JSON.parse(read("audit.json"));
const byKey = new Map(rows.map((r) => [r.key, r]));
assert.equal(byKey.size, 92);
assert.equal(
  new Set([...rows, ...invalid].map((r) => r.session)).size,
  92 + invalid.length,
);
const root = (k) => k.slice(0, -2);
const ids = new Set([...byKey.keys()].map(root));
assert.equal(ids.size, 23);
for (const id of ids) {
  const doc = read(id + ".md");
  const keys = ["D1", "D2", "G1", "G2"].map((s) => id + s);
  const question = doc
    .split("\n\n## " + keys[0] + "\n\n")[0]
    .slice(("# " + id + "\n\n").length);
  for (const [i, k] of keys.entries()) {
    const r = byKey.get(k);
    assert(r, k);
    let a = doc.split("\n\n## " + k + "\n\n")[1];
    a = i === 3 ? a.slice(0, -2) : a.split("\n\n## " + keys[i + 1] + "\n\n")[0];
    if (id.startsWith("N-")) {
      assert.equal(r.users, 1);
      a = a.split("\n\n首次报告\n\n").at(-1);
    } else {
      assert.equal(hash(question), r.queryHash, k);
      if (id.startsWith("self-"))
        assert.equal(r.parent, byKey.get("1-clean" + k.slice(-2)).session);
      else assert.equal(r.publicHash, byKey.get(keys[0]).publicHash);
    }
    assert.equal(hash(a), r.answerHash, k);
  }
}
console.log(
  rows.length,
  "public answers checked;",
  invalid.length,
  "invalid attempts listed separately",
);
