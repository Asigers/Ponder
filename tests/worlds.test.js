import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  solve,
  worldView,
  refreshWorlds,
  decisionContext,
  splitEvidence,
  affected,
} from "../server/worlds.js";
import { init } from "../server/workspace.js";
import { reviewCase } from "../server/experience.js";
import { assignment, prepareChild } from "../server/delegation.js";
const spec = {
  title: "门店",
  domains: { east: [40, 80], west: [40, 80] },
  constraints: [
    { terms: { east: 1, west: 1 }, op: "=", value: 120, ref: "S1" },
  ],
  actions: { A: { terms: {}, offset: 50 }, B: { terms: { east: 1 } } },
  calculations: ["K1"],
};
test("相容反例和没有先验时的机会损失", () => {
  const r = solve(spec);
  assert.equal(r.count, 4);
  assert.equal(r.feasible, 2);
  assert.deepEqual(r.common, []);
  assert.deepEqual(r.regret, { A: 30, B: 10 });
  assert.equal(r.prior, undefined);
  assert.deepEqual(
    r.witnesses.map((x) => x.winners),
    [["A"], ["B"]],
  );
});
test("联合分布、变量信息价值和不相关变量", () => {
  const r = solve({
    ...spec,
    domains: { ...spec.domains, other: [0, 1] },
    probabilities: [0.25, 0.25, 0.25, 0.25],
  });
  assert.deepEqual(r.prior.expected, { A: 50, B: 60 });
  assert.equal(r.prior.evpi, 5);
  assert.deepEqual(r.prior.info, { east: 5, west: 5, other: 0 });
  const stable = solve({
    ...spec,
    domains: { east: [55, 65], west: [55, 65] },
    probabilities: [0.2, 0.8],
  });
  assert.deepEqual(stable.common, ["B"]);
  assert.equal(stable.prior.evpi, 0);
});
test("不相容、空域、超限、未知变量、非法先验均不能生成判断", () => {
  for (const alt of [
    { domains: { east: [10], west: [10] } },
    { domains: { east: [1] } },
    { domains: { east: [1, 1], west: [119] } },
    {
      domains: {
        east: Array.from({ length: 100 }, (_, i) => i),
        west: Array.from({ length: 100 }, (_, i) => i),
      },
    },
    { probabilities: [1] },
    { probabilities: [2, -1] },
    { probabilities: [0.2, 0.3] },
  ])
    assert.throws(() => solve({ ...spec, ...alt }));
});
test("同一平均数下不同输出的打平点与行匹配", () => {
  const v = { name: "avg", value: 20 };
  const check = (high) =>
    splitEvidence(
      { command: "print(y/base)", output: "1 20 1" },
      v,
      "1 10 .5",
      high,
      [v, { name: "base", value: 20 }],
    );
  assert.equal(check("1 30 1.5").rows[0].switchWeight, 0.5);
  assert.equal(check("2 30 1.5").rows.length, 0);
  assert.equal(check("1 30 1.2").rows.length, 0);
});
test("模型版本更新、独立会话文件隔离、关联传播、复核留存", (ctx) => {
  const root = fs.mkdtempSync(join(tmpdir(), "world-"));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const w = join(root, "p/work"),
    child = join(root, "child/work");
  init(w);
  init(child);
  const name = "hypotheses/store.world.json";
  const t = {
    id: "p",
    question: "test",
    inputs: [],
    claims: [
      { id: "C1", calculations: ["K1"] },
      { id: "C2", depends: ["C1"] },
    ],
    calculations: [{ id: "K1" }],
    sources: [],
    reviews: [],
    left: 5,
  };
  fs.writeFileSync(join(w, name), JSON.stringify(spec));
  fs.writeFileSync(join(w, "notes/private.txt"), "x");
  assert(refreshWorlds(w, t));
  assert(!refreshWorlds(w, t));
  assert.deepEqual(
    affected(t, ["K1"]).map((a) => a[0]),
    ["C1", "C2"],
  );
  assert(worldView(t)[0].conflict);
  assert.equal(decisionContext(t, [])[0].可行数, 2);
  const args = { scope: "model", refs: [name] };
  assert.equal(assignment(t, args).question, "test");
  assert.throws(() => assignment(t, { scope: "model", refs: ["../foo"] }));
  prepareChild(root, t, { id: "child" }, args);
  assert(!fs.existsSync(join(child, "notes/private.txt")));
  assert.equal(
    solve(JSON.parse(fs.readFileSync(join(child, name)))).feasible,
    2,
  );
  reviewCase(t, {
    title: "t",
    initial: "a",
    finding: "b",
    evidence: "c",
    scope: "s",
    ref: "K1",
    shareExperiment: true,
  });
  assert(t.cases[0].experiment.alternatives[0].conflict);
  fs.writeFileSync(join(w, name), "{}");
  assert(refreshWorlds(w, t));
  assert(t.worlds[0].error);
  assert.equal(t.worlds[0].version, 2);
  assert.equal(t.worldHistory.length, 1);
});
test("不同解释只有在声明同一约束与同名选项时才自动配对", async () => {
  const { compareWorlds } = await import("../server/worlds.js");
  const build = (id, offset, ref = "S1") => ({
    id,
    version: 1,
    ...solve({
      ...spec,
      constraints: [{ ...spec.constraints[0], ref }],
      actions: { A: { terms: {}, offset }, B: spec.actions.B },
    }),
  });
  const pairs = compareWorlds({
    worlds: [build("a", 20), build("b", 90), build("c", 10, "S2")],
  });
  assert.equal(pairs.length, 1);
  assert(pairs[0].flip);
  assert.deepEqual(pairs[0].common, []);
});
test("三方不同情景下没有共同赢家，保留并列与每个行动的反证", () => {
  const m = solve({
    title: "三方",
    domains: { x: [0, 1, 2] },
    constraints: [],
    actions: {
      A: { terms: { x: 1 } },
      B: { terms: { x: -1 }, offset: 2 },
      C: { terms: {}, offset: 1 },
    },
  });
  assert.deepEqual(m.common, []);
  for (const k of Object.keys(m.regret))
    assert(m.witnesses.some((w) => !w.winners.includes(k)));
});
