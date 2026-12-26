import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
const out = "docs/acceptance/native";
fs.mkdirSync(out, { recursive: true });
const read = (p) => fs.readFileSync(p, "utf8"),
  json = (p) => JSON.parse(read(p)),
  hash = (v) => createHash("sha256").update(v).digest("hex");
const cases = {
  native4: ["prior", "wealth", "coin", "stock", "shuttle"],
  native3: ["stable", "systems", "wealth"],
  native2: ["coin", "shuttle", "stock"],
};
const rows = [];
let pending = 0;
for (const [run, keys] of Object.entries(cases))
  for (const key of keys) {
    const base = join(".ponder-eval", run, key);
    const pair = [];
    for (const arm of ["control", "new"]) {
      const dir = join(base, arm);
      if (!fs.existsSync(dir + "/audit.json")) {
        pending++;
        continue;
      }
      const a = json(dir + "/audit.json");
      if (
        a.users === undefined &&
        json(join(dir, a.id, "task.json")).endReason === "时间已到" &&
        json(join(dir, a.id, "task.json")).state === "整理中"
      ) {
        const task = json(join(dir, a.id, "task.json"));
        assert.equal(task.endReason, "时间已到");
        assert.equal(task.reports.length, 0);
        a.state = "超时未交付";
        a.recovered =
          "评测器暂停与应用收尾冲突。用户消息数从原始分叉记录复核。";
        a.users = read(join(dir, a.id, "pi.jsonl"))
          .trim()
          .split("\n")
          .slice(a.n)
          .map(JSON.parse)
          .filter((e) => e.message?.role === "user").length;
      }
      if (a.users === undefined) {
        pending++;
        continue;
      }
      const d = join(dir, a.id),
        t = json(d + "/task.json");
      const entries = read(d + "/pi.jsonl")
        .trim()
        .split("\n")
        .map(JSON.parse);
      const newer = entries.slice(a.n || 0);
      assert.equal(a.users, a.n ? 0 : 1);
      assert.equal(entries.filter((e) => e.message?.role === "user").length, 1);
      assert.equal(t.inputs.length, 0);
      if (a.n) {
        const prefix = read(base + "/prefix.jsonl");
        assert.equal(hash(prefix), a.prefix);
        assert.equal(
          read(join(a.source, "pi.jsonl"))
            .split("\n")
            .slice(0, a.n)
            .join("\n") + "\n",
          prefix,
        );
        assert.deepEqual(
          entries.slice(1, a.n),
          prefix.trim().split("\n").map(JSON.parse).slice(1),
        );
        assert.equal(entries[a.n - 1].id, a.leaf);
        a.native = json(d + "/native.json");
        assert.equal(a.native.leaf, a.leaf);
        assert.equal(
          a.native.thinking,
          entries
            .slice(0, a.n)
            .findLast((e) => e.type === "thinking_level_change").thinkingLevel,
        );
      }
      const responses = newer
        .filter((x) => x.message?.role === "assistant")
        .map((x) => x.message);
      assert(
        responses.every((x) => x.provider + "/" + x.model === t.selection),
      );
      assert(
        !newer.some((e) => ["custom_message", "compaction"].includes(e.type)),
      );
      const report = t.reports[0]?.original;
      const file = run + "-" + key + "-" + arm + ".md";
      if (report) {
        assert.equal(t.reports.length, 1);
        assert.equal(responses.at(-1).stopReason, "stop");
        fs.writeFileSync(join(out, file), report + "\n");
      }
      const row = {
        run,
        ...a,
        model: t.selection,
        question: t.question,
        context: t.context,
        report: report ? file : null,
        reportHash: report && hash(report + "\n"),
        lastRegisteredClaims:
          !report || key === "stock" || key === "shuttle"
            ? [...new Map(t.claims.map((c) => [c.id, c.text]))]
            : undefined,
        decisionEvidence:
          key === "prior"
            ? {
                start: t.history[0].delta.claims
                  .filter((c) => ["C11", "C16"].includes(c.id))
                  .map((c) => [c.id, c.text]),
                changes: t.claims
                  .filter(
                    (c) =>
                      c.time > t.history[0].time &&
                      ["C11", "C16"].includes(c.id),
                  )
                  .map((c) => [c.id, c.text]),
                observations: t.observations
                  ?.filter((o) => o.time > t.history[0].time)
                  .map((o) =>
                    o.data.判断登记
                      ?.filter((c) => ["C11", "C16"].includes(c[0]))
                      ?.map((c) => [c[0], c[2]]),
                  ),
              }
            : undefined,
        issues: t.issues,
        afterForkTools: newer
          .filter((e) => e.message?.role === "toolResult")
          .map((e) => [e.message.toolName, !!e.message.isError]),
        observations:
          t.observations?.filter((o) => o.time > t.history[0]?.time || !a.n)
            .length || 0,
        answers: t.history
          .slice(
            a.n
              ? t.history.findIndex(
                  (x) => x.time >= Date.parse(entries[a.n - 1].timestamp) - 10,
                )
              : 0,
          )
          .map((h) => h.answer),
      };
      pair.push(row);
      rows.push(row);
      console.log(
        run,
        key,
        arm,
        a.state,
        a.users,
        report?.length,
        new Set(row.answers).size,
      );
    }
    if (pair.length === 2) {
      for (const k of [
        "prefix",
        "workspace",
        "task",
        "left",
        "files",
        "native",
        "model",
        "question",
        "context",
      ])
        assert.deepEqual(pair[0][k], pair[1][k]);
      if (pair[0].session) assert.notEqual(pair[0].session, pair[1].session);
    }
  }
fs.writeFileSync(join(out, "audit.json"), JSON.stringify(rows, null, 2) + "\n");
if (pending) {
  console.log("pending", pending);
  process.exitCode = 1;
}
