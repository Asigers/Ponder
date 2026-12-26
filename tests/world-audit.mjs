import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const read = (p) => JSON.parse(fs.readFileSync(p));
const out = "docs/acceptance/worlds/";
const root = ".ponder-eval/worlds/";
const rows = [],
  seen = new Set();
fs.mkdirSync(out, { recursive: true });
for (const run of ["run1", "run2", "linked1", "linked2"]) {
  const linked = run.startsWith("linked");
  for (const key of linked
    ? ["prior"]
    : ["prior", "wealth", "wind", "reserve", "cars"]) {
    for (const arm of linked ? ["new"] : ["control", "new"]) {
      const dir = root + [run, key, arm].join("/") + "/";
      const a = read(dir + "audit.json");
      const t = read(dir + a.id + "/task.json");
      const file = dir + a.id + "/pi.jsonl";
      const messages = fs
        .readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .map(JSON.parse);
      const session = messages[0].id;
      assert(!seen.has(session));
      seen.add(session);
      const users = messages
        .slice(a.n || 0)
        .filter((m) => m.message?.role === "user").length;
      assert.equal(users, a.leaf ? 0 : 1);
      assert.equal(t.inputs.length, 0);
      assert.equal(a.users, users);
      const block = messages
        .slice(a.n || 0)
        .filter((m) => m.message?.role === "assistant");
      assert(
        block.every(
          (m) => m.message.provider + "/" + m.message.model === t.selection,
        ),
      );
      const name = [run, key, arm].join("-");
      const report = t.reports[0]?.original;
      const split = (t.stress || [])
        .flatMap((s) => s.splits || [])
        .flatMap((m) => m.rows);
      if (key === "prior" && arm === "new") {
        const r = split.find((r) => r.index === 0.12);
        assert.equal(r.reference, 894000);
        assert.deepEqual(r.conditional, [639247, 1503247]);
        assert(Math.abs(r.switchWeight - 254753 / 864000) < 1e-10);
      }
      const row = {
        name,
        key,
        arm,
        run,
        session,
        users,
        selection: t.selection,
        question: t.question,
        leaf: a.leaf,
        prefix: a.prefix,
        workspace: a.workspace,
        task: a.task,
        ms: Math.min(a.left || 360000, 360000),
        state: t.state,
        error: t.error,
        issues: t.issues,
        blocked: a.blocked,
        tokens: t.tokens,
        worldFiles: t.worlds?.length || 0,
        split,
        observed:
          t.modelObservations?.some((o) => o.data.includes("系统均值分解")) ||
          false,
        hash: report && hash(report),
      };
      if (arm === "new") {
        const pair = rows.find(
          (r) =>
            r.name === run.replace("linked", "run") + "-" + key + "-control",
        );
        for (const k of [
          "selection",
          "question",
          "leaf",
          "prefix",
          "workspace",
          "task",
          "ms",
        ])
          assert.equal(row[k], pair[k], name + " " + k);
      }
      rows.push(row);
      fs.writeFileSync(
        out + name + ".md",
        "# " +
          name +
          "\n\n" +
          t.question +
          "\n\n" +
          (report ||
            "未产生首次报告。以下为末次公开登记。\n\n" +
              (t.history.at(-1)?.answer || "无")) +
          "\n",
      );
    }
  }
}
fs.writeFileSync(out + "audit.json", JSON.stringify(rows, null, 2) + "\n");
console.log(
  rows.length,
  rows.filter((r) => r.hash).length,
  rows.filter((r) => r.state === "已完成").length,
);
