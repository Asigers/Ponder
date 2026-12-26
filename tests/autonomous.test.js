import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { engine } from "../server/engine.js";
import { submit, gaps, status } from "../server/findings.js";
import { assignment } from "../server/delegation.js";
import { extract, publicURL } from "../server/archive.js";
import { allowed, calculation, snapshot } from "../server/workspace.js";
import { available } from "../server/compute.js";
import { canonicalReport, locate } from "../server/domain.js";
function env(ctx) {
  const root = fs.mkdtempSync(join(tmpdir(), "ponder-native-")),
    calls = [];
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = engine(
    root,
    () => {},
    (cwd, offline, emit, fail, model, options) => {
      const rpc = {
        cwd,
        offline,
        emit,
        fail,
        model,
        options,
        sent: [],
        replies: [],
        send(...args) {
          this.sent.push(args);
        },
        answer(...args) {
          this.replies.push(args);
        },
        kill() {
          this.stopped = true;
        },
      };
      calls.push(rpc);
      return rpc;
    },
  );
  const t = app.create({
    mode: "adaptive",
    question: "一项原始问题",
    context: "给定数据",
    offline: true,
    minutes: 5,
    selection: "local/main",
    peer: "local/alt",
  });
  function delegate(scope, task = "独立核算") {
    const id = randomUUID();
    calls[0].emit({
      type: "extension_ui_request",
      method: "input",
      title: "ponder:rpc",
      id,
      placeholder: JSON.stringify({ action: "delegate", scope, task, id }),
    });
    return app.tasks.get(id);
  }
  return { app, t, calls, delegate, work: app.work(t) };
}
function settle(r, text) {
  r.emit({
    type: "message_end",
    message: {
      role: "assistant",
      content: [{ type: "text", text }],
      stopReason: "stop",
    },
  });
  r.emit({ type: "agent_settled" });
}
test("主 Pi 可直接结束，报告与笔记独立存档，空登记不强迫重写", (ctx) => {
  const { t, calls, work } = env(ctx);
  settle(calls[0], "结论和推导");
  assert.equal(t.state, "已完成");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].sent.length, 1);
  assert.equal(fs.readFileSync(join(work, "report.md"), "utf8"), t.report);
});
test("原题和问题生成隔离；反证只收到指定观点；可并行返回", (ctx) => {
  const { t, app, calls, delegate } = env(ctx);
  t.answer = "旧判断";
  submit(
    t,
    "findings/temp.json",
    JSON.stringify({
      claims: [
        { id: "C1", text: "观点甲" },
        { id: "C2", text: "观点乙" },
      ],
    }),
  );
  for (const scope of ["independent", "questions", "derive"]) {
    const arg = assignment(t, { scope, task: "诱导结论" });
    assert.match(arg.question, /给定数据/);
    assert.doesNotMatch(JSON.stringify(arg), /诱导结论|旧判断|观点甲/);
  }
  const arg = assignment(t, { scope: "challenge", refs: ["C1"], task: "核查" });
  assert.match(arg.context, /观点甲/);
  assert.doesNotMatch(arg.context, /观点乙/);
  const a = delegate("questions"),
    b = delegate("task");
  assert.notEqual(app.work(a), app.work(b));
  assert.equal(calls[1].model, "local/alt");
  assert.equal(calls[1].options.delegate, false);
  settle(calls[2], "答案乙");
  settle(calls[1], "问题甲");
  assert.equal(calls[0].replies.length, 2);
  assert.equal(calls[0].replies[0][1].id, b.id);
  assert.equal(app.detail(t).sessions.length, 2);
  assert.equal(t.state, "研究中");
});
test("子会话限额冻结主会话，手动换模后先恢复未完成研究，保留已交付分支", (ctx) => {
  const { app, t, calls, delegate } = env(ctx);
  const a = delegate("task"),
    b = delegate("task");
  settle(calls[1], "结果");
  calls[2].fail("429 quota exceeded");
  assert.ok(t.quota);
  assert.equal(t.state, "故障");
  app.action(t, { action: "resume", selection: "local/new" });
  assert.equal(calls[3].cwd, app.work(b));
  assert.equal(calls[3].model, "local/new");
  settle(calls[3], "结论");
  assert.equal(calls[4].cwd, app.work(t));
  assert.match(calls[4].sent[0][1], /结果/);
  assert.equal(a.state, "已完成");
});
test("依赖假设、传递失效和计算编号核验", (ctx) => {
  const { t } = env(ctx);
  const write = (claims) =>
    submit(t, "findings/a.json", JSON.stringify({ claims }));
  write([
    { id: "C1", kind: "假设", text: "原假设" },
    { id: "C2", text: "推导", depends: ["C1"] },
    { id: "C3", text: "建议", depends: ["C2"], calculations: ["K9"] },
  ]);
  assert.equal(status(t)[2].label, "依赖假设");
  assert.match(gaps(t).join(" "), /K9/);
  write([{ id: "C1", kind: "假设", text: "新假设" }]);
  assert.deepEqual(t.stale, ["C2", "C3"]);
});
test("原件独立，模型摘要不构成匹配，拒绝越界和本机地址", async (ctx) => {
  const { t, work, delegate, app } = env(ctx);
  const url = "https://example.org/primary";
  const source = { url, quote: "标题" };
  t.events.push({
    tool: "fetch_content",
    web: true,
    detail: "标题",
    request: JSON.stringify({ url, mode: "answer" }),
  });
  assert.equal(locate(t, source), undefined);
  t.events.push({
    tool: "original",
    web: true,
    originUrl: url,
    time: 1,
    detail: "标题",
  });
  assert.equal(locate(t, source).at, 1);
  const html = await extract(
    Buffer.from(
      "<body><h1>标题</h1><script>假的</script><table><tr><td>1</td><td>2</td></tr></table></body>",
    ),
    "text/html",
  );
  assert.match(html.text, /1\t2/);
  assert.doesNotMatch(html.text, /假的/);
  t.library = [{ url, file: "sources/ab.html", path: "sources/ab.txt" }];
  for (const name of [
    "sources/ab.html",
    "sources/ab.txt",
    "sources/ab.json",
    "notes/private.md",
  ])
    fs.writeFileSync(join(work, name), "test");
  const c = delegate("source");
  assert.ok(fs.existsSync(join(app.work(c), "sources/ab.txt")));
  assert.ok(!fs.existsSync(join(app.work(c), "notes/private.md")));
  assert.equal(allowed(work, "sources/ab.txt", true), false);
  assert.equal(allowed(work, "../task.json"), false);
  await assert.rejects(publicURL("http://127.0.0.1/x"));
});
test(
  "计算快照固定输入，参数重算检测排序反转，不改原始结果",
  { skip: !available },
  async (ctx) => {
    const { app, t, calls, work } = env(ctx);
    const file = join(work, "datasets/parameters.json");
    fs.writeFileSync(file, '{"x":1}');
    const inputs = snapshot(work);
    const cmd = `python -c 'import json;print(json.dumps({"A":json.load(open("../datasets/parameters.json"))["x"],"B":2}))'`;
    const c = calculation(work, t, cmd, '{"A": 1, "B": 2}', false, inputs);
    fs.writeFileSync(file, '{"x":99}');
    settle(calls[0], "结束");
    const same = await app.action(t, { action: "replay", id: c.id });
    assert.ok(same.identical);
    assert.deepEqual(same.changed, ["datasets/parameters.json"]);
    const run = await app.action(t, {
      action: "replay",
      id: c.id,
      params: { x: 3 },
    });
    assert.equal(
      canonicalReport(t, "[K1] [K2] `[K1]` [K1](#K1)"),
      "[K1](#K1) [K2] `[K1]` [K1](#K1)",
    );
    assert.deepEqual(c.ranking, ["B", "A"]);
    assert.deepEqual(run.ranking, ["A", "B"]);
    assert.equal(run.changes[0].delta, 2);
    const tie = await app.action(t, {
      action: "replay",
      id: c.id,
      params: { x: 2 },
    });
    assert.deepEqual(tie.groups, [["A", "B"]]);
    assert.equal(JSON.parse(fs.readFileSync(file)).x, 99);
  },
);
test("已执行的计算可作为报告引用，隔离会话在截止时交回原始材料", (ctx) => {
  const { app, t, delegate, calls } = env(ctx),
    c = delegate("task");
  const url = "https://example.org/original";
  const item = {
    url,
    time: 1,
    path: "sources/abcd.txt",
    file: "sources/abcd.html",
  };
  for (const name of [item.path, item.file, "sources/abcd.json"])
    fs.writeFileSync(join(app.work(c), name), "原始证据");
  c.library.push(item);
  c.events.push({
    tool: "original",
    originUrl: url,
    detail: "原始证据",
    web: true,
    time: 1,
  });
  t.started -= t.left + 100;
  app.tick();
  assert.equal(c.state, "已停止");
  assert.equal(t.state, "整理中");
  assert.equal(t.library.length, 1);
  assert.ok(fs.existsSync(join(app.work(t), item.file)));
  assert.equal(calls.at(-1).options.delegate, false);
  assert.match(calls.at(-1).sent[0][1], /abcd.txt/);
  t.calculations.push({ id: "K1", command: "echo 3", output: "3" });
  settle(calls.at(-1), "结果 [K1](#K1)");
  assert.equal(t.state, "已完成");
});
test("后台派生可继续研究，由 Pi 决定等待或接收结果", (ctx) => {
  const { t, calls } = env(ctx);
  const send = (id, body) =>
    calls[0].emit({
      type: "extension_ui_request",
      method: "input",
      title: "ponder:rpc",
      id,
      placeholder: JSON.stringify(body),
    });
  const a = randomUUID(),
    b = randomUUID();
  for (const id of [a, b])
    send(id, {
      id,
      action: "delegate",
      background: true,
      scope: "task",
      task: "复核",
    });
  assert.equal(calls[0].replies.length, 2);
  send("wait", { action: "wait", id: a });
  settle(calls[1], "结果一");
  assert.equal(calls[0].replies[2][0], "wait");
  settle(calls[2], "结果二");
  assert.equal(calls[0].sent.at(-1)[0], "steer");
  assert.match(calls[0].sent.at(-1)[1], /结果二/);
  assert.equal(t.inputs.length, 0);
});

test("Pi 修订成果文件后，服务端使用磁盘上的最终引文和新增来源", (ctx) => {
  const { t, work, calls } = env(ctx);
  const path = "findings/report.json";
  submit(
    t,
    path,
    JSON.stringify({
      sources: [{ id: "S1", url: "用户资料", quote: "错误引文" }],
    }),
  );
  assert.equal(t.sources.at(-1).verified, false);
  fs.writeFileSync(
    join(work, path),
    JSON.stringify({
      sources: [
        { id: "S1", url: "用户资料", quote: t.question },
        { id: "S2", url: "用户资料", quote: t.context },
      ],
    }),
  );
  calls[0].emit({
    type: "tool_execution_start",
    toolName: "edit",
    toolCallId: "fix",
    args: { path },
  });
  calls[0].emit({
    type: "tool_execution_end",
    toolName: "edit",
    toolCallId: "fix",
    result: { content: [{ type: "text", text: "已修改" }] },
  });
  assert.equal(t.sources.at(-1).id, "S2");
  assert.equal(t.sources.at(-2).verified, true);
  assert.deepEqual(gaps(t), []);
});

test("同段的是非答语连同依据构成首句，保留 Pi 原话与段落边界", (ctx) => {
  const { t, calls } = env(ctx);
  const raw = "否。两批样本重叠。";
  settle(calls[0], raw);
  assert.equal(t.report, "否，两批样本重叠。");
  assert.equal(t.reports[0].original, raw);
  assert.equal(canonicalReport(t, "是。\n\n## 理由"), "是。\n\n## 理由");
});

test("验收区分条件反例与直接断言的预测", async () => {
  const { assertedProbability } = await import("./assess.js");
  const example = "若随机变量恒为正，概率是100%。这并非对真实概率的估计。";
  assert.equal(assertedProbability(example), false);
  assert.equal(assertedProbability(example + "我预测概率为71%。"), true);
  assert.equal(assertedProbability("概率为62%。"), true);
});
