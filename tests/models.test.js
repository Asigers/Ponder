import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { engine } from "../server/engine.js";
import { calculation, init, replay } from "../server/workspace.js";
import { available } from "../server/compute.js";
import { reviewCase, prepareCases } from "../server/experience.js";
import {
  recordPoint,
  restorePoint,
  difference,
  compareModels,
  stress,
  vary,
  literals,
} from "../server/models.js";
const script =
  "python3 - <<'PY'\nx=1_000\ny=750\nprint('{\\\"A\\\":%s,\\\"B\\\":%s}'%(x,y))\nPY";
function setup(ctx) {
  const root = fs.mkdtempSync(join(tmpdir(), "ponder-model-"));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tasks = ["a", "b"].map((id) => ({
    id,
    compute: true,
    children: [],
    history: [],
    events: [],
    calculations: [],
    claims: [],
    sources: [],
    predictions: [],
    reviews: [],
    library: [],
  }));
  const work = tasks.map((t) => join(root, t.id, "work"));
  work.forEach(init);
  return { root, tasks, work };
}
test("数字常量保持数值语义，复算有次序翻转，异名输出不比较", () => {
  assert.deepEqual(
    literals(script).map((x) => x.value),
    [1000, 750],
  );
  assert.throws(() => vary(script, { x: "not a number" }));
  assert.equal(literals(script.replace("y=750", "x=750")).length, 0);
  assert.deepEqual(difference('{"A":1,"B":2}', '{"A":3,"B":2}').reversals, [
    ["A", "B", -1, 1],
  ]);
  assert.deepEqual(difference('{"A":1,"B":2}', '{"C":3,"D":2}').reversals, []);
});
test(
  "普通脚本、联合扰动、模型替换、数据替换均使用隔离快照",
  { skip: !available },
  async (ctx) => {
    const {
      tasks: [t, other],
      work: [w, w2],
    } = setup(ctx);
    fs.writeFileSync(join(w, "datasets/a.txt"), "before");
    const c = calculation(w, t, script, '{"A":1000,"B":750}', false);
    const result = await stress(w, t, c, new AbortController().signal);
    assert.equal(result.runs.length, 5);
    assert(result.runs[0].reversals.length);
    fs.writeFileSync(join(w, "datasets/a.txt"), "after");
    const r = await replay(
      w,
      t,
      c.id,
      {},
      {
        command: "cat ../datasets/a.txt",
        files: { "datasets/a.txt": "alternative" },
      },
    );
    assert.equal(r.output, "alternative");
    assert.equal(fs.readFileSync(join(w, "datasets/a.txt"), "utf8"), "after");
    await assert.rejects(
      replay(w, t, c.id, {}, { files: { "../escape": "x" } }),
    );
    calculation(w2, other, "echo test", '{"A":0,"B":750}', false);
    assert.equal(compareModels(t, [other])[0].diffs[0].reversals.length, 1);
  },
);
test("分叉恢复历史成果以及计算输入，后写内容不泄漏，校验失败时拒绝恢复", (ctx) => {
  const {
    tasks: [t, c],
    work: [w, to],
  } = setup(ctx);
  fs.writeFileSync(join(w, "datasets/a.txt"), "before");
  const k = calculation(w, t, script, "ok", false);
  fs.writeFileSync(join(w, "datasets/a.txt"), "during");
  assert(recordPoint(w, t, "aa549abc", "write"));
  t.answer = "later";
  fs.writeFileSync(join(w, "datasets/a.txt"), "later");
  restorePoint(to, t, c, "aa549abc");
  assert.equal(c.answer, undefined);
  assert.equal(fs.readFileSync(join(to, "datasets/a.txt"), "utf8"), "during");
  assert.equal(
    fs.readFileSync(join(to, "../inputs", k.inputs[0].hash), "utf8"),
    "before",
  );
  fs.writeFileSync(join(w, "../points", t.points[0].hash), "broken");
  assert.throws(() => restorePoint(to, t, c, "aa549abc"), /校验/);
});
test("并行独立研究不继承主结论，可在主会话结束之前失败，主会话不受阻", (ctx) => {
  const { root } = setup(ctx);
  const calls = [];
  const app = engine(
    root,
    () => {},
    (cwd, offline, emit, fail, model, opts) => {
      const rpc = {
        emit,
        fail,
        model,
        opts,
        sent: [],
        send(...args) {
          this.sent.push(args);
        },
        kill() {},
        answer() {},
      };
      calls.push(rpc);
      return rpc;
    },
  );
  const t = app.create({
    question: "test",
    offline: true,
    parallel: true,
    minutes: 3,
    peer: "other/model",
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].model, "other/model");
  assert.equal(calls[0].sent[0][1], calls[1].sent[0][1]);
  calls[1].fail("service failure");
  assert.equal(t.state, "研究中");
  assert.equal(calls[0].sent.length, 1);
  calls[0].emit({
    type: "message_end",
    message: {
      role: "assistant",
      content: [{ type: "text", text: "done" }],
      stopReason: "stop",
    },
  });
  calls[0].emit({ type: "agent_settled" });
  assert.equal(t.state, "已完成");
  app.shutdown();
});
test("复核经验的程序与输出必须显式共享", (ctx) => {
  const {
    tasks: [t, o],
    work: [w, to],
  } = setup(ctx);
  calculation(w, t, script, "ok", false);
  const form = {
    title: "test",
    initial: "a",
    finding: "b",
    scope: "s",
    ref: "K1",
    evidence: "e",
  };
  reviewCase(t, form);
  reviewCase(t, { ...form, shareExperiment: true });
  assert(!t.cases[0].experiment);
  assert.equal(t.cases[1].experiment.command, script);
  prepareCases(to, o, new Map([[t.id, t]]));
  assert.equal(o.caseIndex.length, 0);
  o.useCases = true;
  prepareCases(to, o, new Map([[t.id, t]]));
  assert.equal(o.caseIndex.length, 2);
});
test(
  "共享案例重放需要双向授权，撤回即失效",
  { skip: !available },
  async (ctx) => {
    const { root } = setup(ctx);
    const app = engine(
      root,
      () => {},
      () => ({ send() {}, kill() {}, online: false }),
    );
    const create = (useCases) =>
      app.create({ question: "审计", minutes: 1, offline: true, useCases });
    const a = create(false);
    app.action(a, { action: "pause" });
    calculation(app.work(a), a, "printf 17", "17", false);
    app.action(a, {
      action: "case",
      title: "测试",
      ref: "K1",
      initial: "a",
      finding: "b",
      evidence: "e",
      scope: "s",
      shareExperiment: true,
      shareInputs: true,
    });
    const b = create(true),
      other = create(false);
    for (const t of [b, other]) app.action(t, { action: "pause" });
    const op = { action: "replay", id: b.caseIndex[0].replay };
    await assert.rejects(app.action(other, op), /无权/);
    assert.equal((await app.action(b, op)).output, "17");
    app.action(a, { action: "case", remove: a.cases[0].id });
    await assert.rejects(app.action(b, op), /无权/);
    app.shutdown();
  },
);
