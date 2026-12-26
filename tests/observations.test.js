import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { engine } from "../server/engine.js";
import { submit } from "../server/findings.js";
import {
  profile,
  cognition,
  observation,
  materials,
} from "../server/observations.js";
import { probe } from "../server/probes.js";
import { available } from "../server/compute.js";
import { allowed, calculation, snapshot } from "../server/workspace.js";
import { prepareChild, assignment } from "../server/delegation.js";
import { randomUUID } from "node:crypto";
function lab(ctx) {
  const root = fs.mkdtempSync(join(tmpdir(), "ponder-evidence-")),
    calls = [];
  const app = engine(
    root,
    () => {},
    (cwd, offline, emit) => {
      const replies = [];
      const rpc = {
        emit,
        send() {},
        kill() {},
        answer(id, v) {
          replies.push(v);
        },
        replies,
      };
      calls.push(rpc);
      return rpc;
    },
  );
  ctx.after(() => {
    app.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const create = (args = {}) =>
    app.create({ question: "验证重算", minutes: 5, offline: true, ...args });
  const t = create(),
    work = app.work(t);
  return { root, t, app, calls, work, create };
}
test("同权重与分开加权、区间边界、重复计数", () => {
  const result = profile("组,列A,列B,样本A,样本B\np,3,2,100,0\nq,10,9,0,100");
  assert.deepEqual(result[0].separate[0], ["样本A", "样本B", 3, 9]);
  assert.ok(result[0].common.every(([, a, b]) => a > b));
  const slices = profile("序号\t开始\t结束\nx\t0\t9\ny\t9\t13\nz\t2\t7");
  assert.deepEqual(slices[0].nonzero, [["x", "z", 5]]);
  assert.equal(profile("X,Y,Z\nA,3,4\nA,3,4")[0].count, 1);
  assert.deepEqual(profile("X,Y,Z\nA,,4\nB,4,5"), []);
});
test("同标题、相同字节和转载片段分别记录", () => {
  const title = "An example with two revisions";
  const docs = materials({
    library: [
      { path: "a", hash: "H", title },
      { path: "b", hash: "H", title },
      { path: "c", hash: "I", title },
    ],
    sources: [
      { id: "S1", url: "u", quote: title },
      { id: "S2", url: "v", quote: title },
    ],
  });
  assert.equal(docs.documents, 2);
  assert.ok(docs.links.some((x) => x.type.includes("同标题")));
  assert.ok(docs.links.some((x) => x.type.includes("字节")));
  assert.ok(docs.links.some((x) => x.type === "相同引文"));
});
test("条件依赖、竞争解释、撤回、跨会话依据与版本审计", (ctx) => {
  const { t } = lab(ctx);
  submit(
    t,
    "entry",
    JSON.stringify({
      claims: [
        { id: "H", text: "输入不变", kind: "假设" },
        {
          id: "R",
          text: "保持现状",
          kind: "建议",
          depends: ["H"],
          alternatives: ["降低容量"],
          calculations: ["K1"],
        },
      ],
    }),
  );
  t.probes = [{ id: "K1", crossings: [{}] }];
  const before = cognition(t);
  const r = before.concerns.find((x) => x.id === "R");
  assert.ok(r.gaps.some((x) => x.includes("H")));
  assert.ok(r.gaps.some((x) => x.includes("K1")));
  assert.ok(before.edges.some((e) => e.to === "降低容量"));
  const obs = observation(t, before);
  t.observations = [obs];
  submit(
    t,
    "entry",
    JSON.stringify({
      claims: [
        {
          id: "H",
          text: "输入不变",
          kind: "假设",
          state: "撤回",
          change: "实测输入变化",
        },
      ],
    }),
  );
  const after = cognition(t);
  assert.ok(
    after.concerns.find((c) => c.id === "R").gaps.includes("依赖已变化"),
  );
  assert.equal(after.revisions[0].reason, "实测输入变化");
  assert.equal(observation(t, after).delta.登记修订, 1);
});
test("历史案例需复核依据且显式启用，独立会话与默认分支不继承", (ctx) => {
  const { root, t, app, create } = lab(ctx);
  submit(
    t,
    "entry",
    JSON.stringify({ claims: [{ id: "H", text: "验算记录" }] }),
  );
  app.action(t, { action: "pause" });
  const data = {
    action: "case",
    initial: "先验",
    title: "重算",
    finding: "复核后",
    evidence: "依据",
    scope: "单一输入",
  };
  assert.throws(() => app.action(t, { ...data, ref: "missing" }));
  app.action(t, { ...data, ref: "H" });
  assert.equal(create().caseIndex.length, 0);
  const open = create({ useCases: true });
  assert.equal(open.caseIndex.length, 1);
  const file = open.caseIndex[0].path;
  assert.equal(allowed(app.work(open), file, true), false);
  assert.equal(
    JSON.parse(fs.readFileSync(join(app.work(open), file))).initial,
    "先验",
  );
  const child = create();
  prepareChild(root, open, child, { scope: "inherit" });
  assert.equal(fs.existsSync(join(app.work(child), file)), false);
  app.action(t, { action: "case", remove: t.cases[0].id });
  assert.equal(create({ useCases: true }).caseIndex.length, 0);
});
test("隔离实验只收到选定的输入，指定假设隔离原结论", (ctx) => {
  const { root, t, create, work, app } = lab(ctx);
  t.answer = "私有判断";
  const c = create();
  const name = "datasets/x.csv";
  fs.writeFileSync(join(work, name), "abc");
  fs.writeFileSync(join(work, "datasets/y.csv"), "secret");
  const args = { scope: "experiment", datasets: [name], assumptions: ["P"] };
  assert.ok(!JSON.stringify(assignment(t, args)).includes(t.answer));
  prepareChild(root, t, c, args);
  assert.equal(fs.readFileSync(join(app.work(c), name), "utf8"), "abc");
  assert.ok(!fs.existsSync(join(app.work(c), "datasets/y.csv")));
  assert.throws(() =>
    prepareChild(root, t, c, { ...args, datasets: ["../task.json"] }),
  );
  assert.equal(
    JSON.parse(assignment(t, { scope: "premise", assumptions: ["P"] }).context)
      .假设[0],
    "P",
  );
});
test(
  "Pi context 得到隔离实验的排序反转，未发出后续指令且快照保持原样",
  { skip: !available },
  async (ctx) => {
    const { calls, t, work } = lab(ctx);
    const rpc = calls[0],
      file = join(work, "datasets/parameters.json");
    fs.writeFileSync(file, '{"x":4}');
    fs.writeFileSync(join(work, "datasets/ranges.json"), '{"x":[0,12]}');
    const command = `python -c 'import json;print(json.dumps({"L":json.load(open("../datasets/parameters.json"))["x"],"R":5}))'`;
    const toolCallId = randomUUID(),
      toolName = "compute_bash";
    rpc.emit({
      type: "tool_execution_start",
      toolName,
      toolCallId,
      args: { command },
    });
    rpc.emit({
      type: "tool_execution_end",
      toolName,
      toolCallId,
      result: { content: [{ type: "text", text: '{"L": 4, "R": 5}' }] },
    });
    rpc.emit({
      type: "extension_ui_request",
      method: "input",
      title: "ponder:rpc",
      id: "query",
      placeholder: JSON.stringify({ action: "observe" }),
    });
    for (let n = 0; n < 200 && !rpc.replies.length; n++)
      await new Promise((r) => setTimeout(r, 50));
    const edge = rpc.replies.at(-1).data.计算观测[0].数值排序变化[0];
    assert.ok(edge.interval[0] <= 5 && edge.interval[1] >= 5);
    assert.equal(t.replays, undefined);
    assert.equal(t.state, "研究中");
    assert.equal(fs.readFileSync(file, "utf8"), '{"x":4}');
    assert.equal(t.observations.length, 1);
  },
);
test(
  "同输入不复现、无参数、没有数值映射不伪造边界",
  { skip: !available },
  async (ctx) => {
    const { work, t } = lab(ctx);
    const c = calculation(
      work,
      t,
      "echo bad",
      '{"a":1,"b":3}',
      false,
      snapshot(work),
    );
    assert.equal(await probe(work, t, c), undefined);
    fs.writeFileSync(join(work, "datasets/parameters.json"), '{"x":0}');
    const z = calculation(
      work,
      t,
      `echo '{"a":1,"b":2}'`,
      '{"a":1,"b":3}',
      false,
    );
    const p = await probe(work, t, z);
    assert.equal(p.unstable, true);
    assert.equal(p.crossings.length, 0);
    const n = calculation(work, t, "echo test", "test", false);
    assert.equal(await probe(work, t, n), undefined);
  },
);

test("同址版本保留差异，跨会话同名数值只登记分歧", (ctx) => {
  const { t, create } = lab(ctx);
  const other = create();
  const url = "https://example.com/dataset";
  t.library = [
    { hash: "v1", url, path: "file1" },
    { hash: "v2", url, path: "file2" },
  ];
  t.calculations = [{ id: "K1", output: '{"P":10,"Q":2}' }];
  other.calculations = [{ id: "K1", output: '{"P":1,"Q":2}' }];
  other.report = "独立结果";
  const k = cognition(t, [other]);
  assert.equal(k.materials.links[0].type, "同一地址内容变化");
  assert.deepEqual(k.comparisons[0].flipped, [["P", "Q"]]);
  assert.deepEqual(k.comparisons[0].changed, [["P", 10, 1]]);
  assert.notEqual(k.comparisons[0].a, k.comparisons[0].b);
  assert.equal(t.claims.length, 0);
});

test("显式上传的数值参数进入工作区，拒绝越界与未出现在材料中的输入", (ctx) => {
  const { app, create } = lab(ctx);
  const file = { name: "parameters.json", content: '{"p":8}' };
  const t = create({
    context: file.name + "\n" + file.content,
    dataFiles: [file],
  });
  assert.equal(
    fs.readFileSync(join(app.work(t), "datasets", file.name), "utf8"),
    file.content,
  );
  assert.ok(
    observation(t, cognition(t)).data.题面数据文件.includes(
      "datasets/parameters.json",
    ),
  );
  assert.throws(() => create({ dataFiles: [file] }));
  assert.throws(() =>
    create({
      context: "../x.csv\nx",
      dataFiles: [{ name: "../x.csv", content: "x" }],
    }),
  );
});
test("浏览器验证与 cookie 墙不作证，普通文章提及 cookie 不误杀", async () => {
  const { accessWall } = await import("../server/archive.js");
  assert.ok(
    accessWall({
      ext: "html",
      title: "pubmed.ncbi.nlm.nih.gov",
      text: "【¶1】 Cookies must be enabled\n【¶2】 Enable cookies",
    }),
  );
  assert.ok(
    accessWall({
      ext: "html",
      title: "Checking your browser - reCAPTCHA",
      text: "检查中",
    }),
  );
  assert.ok(
    !accessWall({
      ext: "html",
      title: "浏览器技术",
      text: "文章介绍 cookies must be enabled 这一提示。",
    }),
  );
});
test("引文定位精确到遗漏标注的位置，不放宽匹配", (ctx) => {
  const { t } = lab(ctx);
  const url = "https://example.org/record";
  const q = "The observations showed a large difference";
  t.events.push({
    originUrl: url,
    web: true,
    tool: "original",
    time: Date.now(),
    detail: q + " (2–4).",
  });
  submit(
    t,
    "entry",
    JSON.stringify({ sources: [{ id: "S1", url, quote: q + "." }] }),
  );
  assert.equal(t.sources[0].verified, false);
  assert.match(observation(t, cognition(t)).data.引文定位差异[0], /2–4/);
});
