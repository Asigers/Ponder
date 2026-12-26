import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { init } from "../server/workspace.js";
import { project, prioritize } from "../server/projection.js";
import {
  parseScript,
  support,
  updateRevision,
  viewRevision,
} from "../server/revision.js";
import { solve } from "../server/worlds.js";
const script =
  "python3 - <<'PY'\nbase=10\nmean_x=20\nfor q in [0.25,0.5]:\n    y=q*mean_x\n    print(q,y,y/base)\nPY";
const task = () => ({
  claims: [
    {
      id: "C1",
      version: 1,
      calculations: ["K1"],
      support: ["S1"],
      text: "first",
    },
    { id: "C2", version: 1, depends: ["C1"], text: "second" },
  ],
  sources: [{ id: "S1", verified: true }],
  calculations: [{ id: "K1", command: script }],
  stress: [
    {
      id: "K1",
      splits: [
        {
          variable: "mean_x",
          mean: 20,
          submeans: [10, 30],
          rows: [
            {
              index: 0.5,
              denominator: "base",
              reference: 10,
              conditional: [5, 15],
              margins: [-5, 5],
            },
          ],
        },
      ],
    },
  ],
});
test("动态投影不改原历史、工具配对、用户约束与最近消息", () => {
  const out = {
    role: "toolResult",
    toolCallId: "x",
    toolName: "read",
    content: [{ type: "text", text: "a".repeat(8000) }],
  };
  const a = [
    { role: "user", content: "question" },
    {
      role: "assistant",
      content: [{ type: "toolCall", id: "x", arguments: { path: "x.txt" } }],
    },
    out,
    ...Array(6).fill(out),
  ];
  const b = project(a, {}, 500);
  assert.equal(a[2].content[0].text.length, 8000);
  assert(b[2].content[0].text.includes("归档摘要"));
  assert.equal(b[2].toolCallId, "x");
  assert.deepEqual(b.slice(3), a.slice(3));
  assert.equal(b[0], a[0]);
  assert.deepEqual(project(a, null), a);
  assert.deepEqual(prioritize({ 隔离复算: [{ id: "K2" }] }).隔离复算, [
    { id: "K2" },
  ]);
});
test("AST 记录计算身份，不执行代码，不用相等数值合并符号", async () => {
  const p = await parseScript(
    script.replace("base=10", "raise RuntimeError()\nbase=20"),
  );
  assert.equal(p.tables[0].index, "q");
  assert.deepEqual(p.bindings[2].inputs, ["mean_x", "q"]);
  assert.equal(p.bindings[0].literal, 20);
  assert.equal((await parseScript("echo 10")).status, "unsupported");
});
test("变化沿依赖传递，独立引文保留，修订后重算，不改写原判断", () => {
  const t = task(),
    before = structuredClone(t);
  assert.deepEqual(support(t)[1].paths[0].path, ["C2", "C1"]);
  assert.deepEqual(t, before);
  t.claims.push({ id: "C1", version: 2, text: "fixed", support: ["S1"] });
  assert.equal(support(t)[1].paths.length, 0);
  t.sources[0].verified = false;
  assert.equal(support(t)[1].paths[0].source, "S1");
  t.claims.push({ id: "C1", state: "撤回" });
  assert.equal(support(t)[1].paths[0].type, "撤回");
});
test("维持 p、改变均值，定义改名产生新版本，历史保留", async (ctx) => {
  const w = fs.mkdtempSync(join(tmpdir(), "revisions"));
  ctx.after(() => fs.rmSync(w, { recursive: true, force: true }));
  init(w);
  const t = task();
  await updateRevision(w, t);
  const r = viewRevision(t).data.语义绑定[0].反转见证[0];
  assert.deepEqual(r.固定输入, { q: 0.5 });
  assert.deepEqual(r.变化输入, { mean_x: [10, 30] });
  assert(!(await updateRevision(w, t)));
  const uid = t.revision.reg.vars[0].uid;
  fs.writeFileSync(
    join(w, "hypotheses/x.variables.json"),
    JSON.stringify([
      {
        calculation: "K1",
        symbol: "base",
        meaning: "rate",
        unit: "ratio",
        bounds: [0, 1],
      },
    ]),
  );
  assert(await updateRevision(w, t));
  assert.equal(t.revisionLog.at(-1).changedVariables[0].uid, uid);
  assert.equal(t.revision.reg.vars[0].issue, "常量越界");
});
test("充分条件仅在可行域中检验，既不误用旧版本也不把空域当证明", () => {
  const t = task();
  t.stress = [];
  const m = solve({
    title: "a",
    domains: { x: [1, 2, 3] },
    constraints: [{ terms: { x: 1 }, op: ">=", value: 2, ref: "S1" }],
    actions: { left: { terms: { x: 1 } }, right: { terms: {}, offset: 2.5 } },
    rules: [2, 3, 4].map((value) => ({
      claim: "C1",
      version: 1,
      when: [{ terms: { x: 1 }, op: ">=", ref: "limit", value }],
      winner: "left",
    })),
  });
  assert.deepEqual(
    m.tests.map((x) => x.status),
    ["域内反例", "域内成立", "前件无解"],
  );
  assert.equal(m.tests[0].witness.x.x, 2);
  t.worlds = [{ ...m, id: "test" }];
  assert(support(t)[1].paths[0].rule);
  t.claims[0].version = 2;
  assert.equal(support(t)[1].paths.length, 0);
});
