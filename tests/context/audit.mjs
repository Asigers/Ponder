import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const dir = "docs/acceptance/context/";
fs.mkdirSync(dir, { recursive: true });
const read = (p) => JSON.parse(fs.readFileSync(p));
const lines = (p) =>
  fs.readFileSync(p, "utf8").trim().split("\n").map(JSON.parse);
const rows = [];
for (const arm of ["natural", "full", "masked", "neutral", "final"])
  for (const i of arm === "final" ? [1, 2, 3] : [1, 2]) {
    const key = arm + i,
      base = ".ponder-eval/wire/" + key + "/prior/new/",
      a = read(base + "audit.json"),
      d = base + a.id + "/";
    const task = read(d + "task.json"),
      probe = fs.existsSync(d + "probe.json") ? read(d + "probe.json") : null;
    if (arm !== "natural" && !probe) assert.equal(key, "final2");
    const trace = lines(d + "wire.jsonl"),
      sent = trace.filter((e) => e.event === "sent");
    const msgs = lines(d + "pi.jsonl")
      .slice(a.n)
      .map((x) => x.message)
      .filter((x) => x?.role === "assistant");
    assert.equal(a.users, 0);
    assert.equal(a.leaf, "9d2cbeca");
    assert.equal(sent.length, msgs.length);
    assert.equal(
      sent.length,
      key === "final2"
        ? 1
        : arm === "natural" || arm === "neutral" || arm === "final"
          ? 2
          : 1,
    );
    assert.equal(msgs.at(-1).stopReason, "stop");
    for (const k of ["prefix", "task", "workspace"])
      assert.equal(a[k], rows[0]?.[k] ?? a[k]);
    const packets = sent.map((s, j) => {
      const status = trace.find(
        (t) => t.id === s.id && t.event === "response",
      )?.status;
      assert.equal(status, 200);
      assert.equal(s.last, probe && j === sent.length - 1 ? "user" : "tool");
      const tool = s.evidence.find((e) => e.role === "tool");
      assert.equal(tool.i, s.count - (s.last === "user" ? 2 : 1));
      for (const k of ["1503247", "0.294853", "10800000"])
        assert.equal(tool.markers.includes(k), arm !== "masked");
      const m = msgs[j];
      assert.equal(m.model, s.model);
      return {
        ...s,
        status,
        input: m.usage.input,
        cacheRead: m.usage.cacheRead,
        stop: m.stopReason,
        tools: m.content
          .filter((x) => x.type === "toolCall")
          .map((x) => [x.name, x.arguments.path]),
      };
    });
    const answer = task.reports[0].original;
    const body = answer.replace(/[,{}]/g, "");
    if (arm === "full")
      for (const s of [
        "639247",
        "1503247",
        "0.2948530092592593",
        "812047",
        "984847",
      ])
        assert(body.includes(s), key + " " + s);
    if (arm === "masked") assert(answer.includes("缺失"));
    rows.push({
      key,
      condition: key === "final2" ? "stopped-before-probe" : arm,
      session: a.session,
      leaf: a.leaf,
      task: a.task,
      prefix: a.prefix,
      workspace: a.workspace,
      probe,
      packets,
      answerHash: hash(answer),
    });
    fs.writeFileSync(
      dir + key + ".md",
      "# " +
        key +
        "\n\n" +
        (probe?.question ??
          (key === "final2"
            ? "首轮直接出报告，未触发第二轮诊断。"
            : "原断点直接续跑，无新增问题。")) +
        "\n\n" +
        answer +
        "\n",
    );
  }
assert.equal(new Set(rows.map((x) => x.session)).size, 11);
for (const k of ["counterexample", "historyHash", "question"])
  assert.equal(new Set(rows.slice(2, 6).map((r) => r.probe[k])).size, 1);
fs.writeFileSync(dir + "audit.json", JSON.stringify(rows, null, 2) + "\n");
console.log(
  rows.length,
  "sessions",
  rows.flatMap((r) => r.packets).length,
  "requests",
);
