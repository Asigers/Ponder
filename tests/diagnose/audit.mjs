import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { conditions, models, entries, source } from "./conditions.mjs";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const read = (f) => JSON.parse(fs.readFileSync(f));
const base = ".ponder-eval/diagnose/",
  out = "docs/acceptance/diagnose/";
const rows = [],
  missing = [],
  groups = {},
  sessions = new Set(),
  same = new Map();
const lines = fs.readFileSync(source + "/pi.jsonl", "utf8").split("\n");
for (const id of [...Object.keys(conditions), "N-car", "N-sun"]) {
  const spec = conditions[id];
  let doc = "# " + id + "\n\n";
  for (const arm of ["D", "G"])
    for (const rep of ["1", "2"]) {
      const k = id + arm + rep,
        dir = base + k + "/",
        file = dir + "result.json";
      if (!fs.existsSync(file)) {
        missing.push(k);
        continue;
      }
      const r = read(file);
      assert.equal(r.model, models[arm]);
      assert.equal(r.arm, arm);
      assert.equal(r.rep, rep);
      const audit = { key: k, model: r.model, session: r.session || r.id };
      assert(!sessions.has(audit.session));
      sessions.add(audit.session);
      if (spec) {
        assert.equal(r.id, id);
        assert.equal(r.queryHash, hash(spec.text));
        assert.equal(r.calls, 1);
        assert.equal(r.effort, "medium");
        assert.equal(r.end, "stop");
        assert(!r.answer.includes("DSML"), k);
        if (spec.cut === "own") {
          const d = base + "1-clean" + arm + rep + "/",
            p = read(d + "result.json");
          assert.equal(r.parent, p.session);
          const fp = fs.globSync(d + p.attempt + "/*.jsonl")[0];
          assert.equal(r.prefix, hash(fs.readFileSync(fp)));
          assert.equal(r.messages, 3);
        } else {
          if (spec.cut) {
            assert.equal(
              r.prefix,
              hash(lines.slice(0, spec.cut + 1).join("\n") + "\n"),
            );
            assert.equal(r.leaf, entries[spec.cut].id);
          }
          assert.equal(r.publicHash, same.get(id) || r.publicHash);
          same.set(id, r.publicHash);
        }
        const {
          messages,
          leaf,
          parent,
          prefix,
          queryHash,
          publicHash,
          effort,
          payloadBytes,
          started,
          elapsed,
          usage,
        } = r;
        Object.assign(audit, {
          messages,
          leaf,
          parent,
          prefix,
          queryHash,
          publicHash,
          effort,
          payloadBytes,
          started,
          elapsed,
          tokens: usage.totalTokens,
          inputWithCache: usage.input + usage.cacheRead,
        });
      } else {
        const t = read(dir + r.id + "/task.json");
        assert.equal(t.inputs.length, 0);
        assert.equal(r.users, 1);
        assert.deepEqual(r.steers, []);
        const msgs = fs
          .readFileSync(dir + r.id + "/pi.jsonl", "utf8")
          .trim()
          .split("\n")
          .map(JSON.parse);
        const used = [
          ...new Set(
            msgs
              .filter((x) => x.message?.role === "assistant")
              .map((x) => x.message.provider + "/" + x.message.model),
          ),
        ];
        assert.deepEqual(used, [r.model]);
        assert.equal(same.get(id) || r.question, r.question);
        same.set(id, r.question);
        const { state, blocked, users, tokens, answers, tools } = r;
        Object.assign(audit, {
          state,
          effort: msgs.find((x) => x.type === "thinking_level_change")
            ?.thinkingLevel,
          issues: r.issues,
          blocked,
          users,
          tokens,
          updates: answers.length,
          tools: tools.length,
          toolErrors: tools.filter((x) => x[1]).length,
          children: Object.keys(r.children || {}).length,
          report: Boolean(r.report),
        });
      }
      if (!doc.includes("## ")) doc += (spec?.text ?? r.question) + "\n\n";
      doc += "## " + k + "\n\n";
      if (!spec)
        doc += "公开登记\n\n" + r.answers.join("\n\n") + "\n\n首次报告\n\n";
      const body = r.answer ?? r.report ?? "（无报告）";
      doc += body + "\n\n";
      audit.answerHash = hash(body);
      rows.push(audit);
    }
  groups[id] = doc;
}
const invalid = fs.globSync(base + "*/invalid-*.json").map((f) => {
  const r = read(f);
  return {
    key: r.id + r.arm + r.rep,
    session: r.session,
    tokens: r.usage.totalTokens,
    reason: "DSML",
    answerHash: hash(r.answer),
  };
});
console.log({
  missing,
  invalid,
  valid: rows.length,
  tokens: rows.reduce((s, r) => s + r.tokens, 0),
});
if (missing.length) process.exit(1);
assert.equal(rows.length, 92);
for (const id of ["self-pair", "3-D", "1-clean"]) {
  const other = {
    "self-pair": "self-ident",
    "3-D": "ident-pair",
    "1-clean": "ident-clean",
  }[id];
  assert.equal(
    conditions[id].text.split("\n").slice(0, -1).join("\n"),
    conditions[other].text.split("\n").slice(0, -1).join("\n"),
  );
  for (const suffix of ["D1", "D2", "G1", "G2"]) {
    const find = (k) => rows.find((x) => x.key === k + suffix);
    assert.equal(find(id).prefix, find(other).prefix);
  }
}
fs.mkdirSync(out, { recursive: true });
for (const [id, doc] of Object.entries(groups))
  fs.writeFileSync(out + id + ".md", doc);
fs.writeFileSync(
  out + "audit.json",
  JSON.stringify({ rows, invalid }, null, 2) + "\n",
);
