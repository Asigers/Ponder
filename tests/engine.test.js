import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { engine } from "../server/engine.js";
import {
  remaining,
  publish,
  issues,
  review,
  latest,
  exportReport,
} from "../server/domain.js";
function harness(test) {
  const dir = mkdtempSync(join(tmpdir(), "ponder-tests-"));
  const calls = [];
  const start = (cwd, offline, receive, close, selection) => {
    const x = {
      online: true,
      offline,
      selection,
      receive,
      close,
      send: (...args) => x.sent.push(args),
      sent: [],
      kill: () => (x.killed = true),
    };
    calls.push(x);
    return x;
  };
  const app = engine(dir, () => {}, start);
  const t = app.create({
    mode: "A",
    question: "同一调查记录招聘从100降至80",
    minutes: 60,
  });
  test.after(() => rmSync(dir, { recursive: true }));
  return { app, calls, t, reload: () => engine(dir, () => {}, start) };
}
const node = { id: "N1", title: "招聘", state: "已完成", why: "计算降幅" };
const source = {
  id: "S1",
  title: "调查",
  origin: "调查",
  url: "用户资料",
  quote: "从100降至80",
  date: "未知",
  location: "题目",
  summary: "招聘",
};
const claim = {
  id: "C1",
  node: "N1",
  kind: "事实",
  text: "下降20%",
  basis: "20/100",
  challenge: "同口径",
  limit: "本调查",
  change: "计算",
  support: ["S1"],
  state: "成立",
};
const data = {
  nodes: [node],
  claims: [claim],
  sources: [source],
  answer: "下降20%",
  open: "无",
  stop: "给定范围已复算",
};
const record = (t, d) => publish(t, JSON.stringify(d));
test("冻结、延时、过期回调隔离、恢复、时限收尾", (ctx) => {
  const { app, calls, t } = harness(ctx);
  app.action(t, { action: "pause" });
  const left = t.left;
  assert.equal(remaining(t, Date.now() + 100000), left);
  assert.ok(calls[0].killed);
  calls[0].receive({ type: "agent_settled" });
  assert.equal(t.state, "暂停");
  app.action(t, { action: "extend", minutes: 5 });
  assert.equal(t.left, left + 300000);
  app.action(t, { action: "resume" });
  t.started -= t.left + 10;
  app.tick();
  assert.equal(t.state, "整理中");
  assert.ok(calls[1].killed);
  assert.match(calls[2].sent[0][1], /时间已到/);
  assert.throws(() => app.action(t, { action: "input", detail: "新探索" }));
});
test("干预沿用原生 steer、提前结束、故障恢复", (ctx) => {
  const { app, calls, t } = harness(ctx);
  app.action(t, { action: "input", detail: "核对口径" });
  assert.equal(calls[0].sent[1][0], "steer");
  calls[0].close("网络故障");
  assert.equal(t.state, "故障");
  app.action(t, { action: "resume" });
  assert.match(calls[1].sent[0][1], /核对口径/);
  app.action(t, { action: "finish" });
  assert.equal(t.state, "整理中");
  assert.equal(calls.length, 3);
});
test("agent_end 不等于完成，等待 settled，缺失交付自动反馈原会话，重复缺口终止", (ctx) => {
  const { t, calls } = harness(ctx);
  const { receive } = calls[0];
  receive({ type: "agent_end" });
  assert.equal(t.state, "研究中");
  receive({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "stop",
      content: [{ type: "text", text: "无依据" }],
    },
  });
  receive({ type: "agent_settled" });
  assert.equal(t.state, "研究中");
  assert.equal(calls.length, 1);
  assert.match(calls[0].sent[1][1], /交付检查发现/);
  settle(calls[0], "无依据");
  assert.equal(t.state, "已结束（有缺口）");
  assert.equal(calls[0].sent.length, 2);
});
test("匹配来源、假引用、传递复核和版本保留", (ctx) => {
  const { t } = harness(ctx);
  t.report = "下降20% [S1](#S1)";
  const b = { ...claim, id: "C2", depends: ["C1"] },
    c = { ...claim, id: "C3", depends: ["C2"] };
  record(t, { ...data, claims: [claim, b, c] });
  assert.deepEqual(issues(t), []);
  record(t, { claims: [{ ...claim, text: "修订" }] });
  assert.deepEqual(t.stale, ["C2", "C3"]);
  record(t, { claims: [b, c] });
  assert.deepEqual(issues(t), []);
  assert.equal(t.claims.length, 6);
  assert.equal(t.claims[0].text, "下降20%");
  record(t, { sources: [{ ...source, quote: "捏造" }] });
  assert.ok(issues(t).length);
});
test("崩溃恢复、分支隔离和导出", (ctx) => {
  const { t, app, reload } = harness(ctx);
  record(t, data);
  app.action(t, { action: "extend", minutes: 2 });
  const restored = reload(),
    p = restored.tasks.get(t.id);
  assert.equal(p.state, "故障");
  const branch = restored.create({ parent: p.id, minutes: 15, branch: "N1" });
  record(branch, { claims: [{ ...claim, text: "修正" }] });
  assert.equal(p.claims.length, 1);
  assert.equal(branch.claims.length, 2);
  assert.match(exportReport(branch), /修正/);
});
test("新数据推翻预测，保留每版、日期、基准、判错规则与错误原因", (ctx) => {
  const { t } = harness(ctx);
  const p = {
    id: "P1",
    claim: "C1",
    text: "销量上升",
    due: "2020-01-01",
    metric: "年销量",
    base: "100",
    rule: "不超过100则错误",
  };
  record(t, { predictions: [p] });
  const snapshot = JSON.stringify(t.predictions);
  review(t, {
    id: "P1",
    version: 1,
    verdict: "错误",
    evidence: "真实90",
    reason: "事实与原预测相反，忽略需求下降",
  });
  assert.equal(snapshot, JSON.stringify(t.predictions));
  record(t, { predictions: [{ ...p, text: "销量下降", due: "2099-01-01" }] });
  assert.throws(() =>
    review(t, {
      id: "P1",
      version: 2,
      verdict: "正确",
      evidence: "90",
      reason: "下降",
    }),
  );
  assert.equal(latest(t.predictions)[0].version, 2);
  assert.equal(t.reviews[0].verdict, "错误");
});
test("检索摘要和跨文档错引都不能充当原文", (ctx) => {
  const { t } = harness(ctx);
  const urls = ["https://example.org/a", "https://example.org/b"];
  t.events.push(
    {
      time: 1,
      title: "web_search 完成",
      request: JSON.stringify({ url: urls[0] }),
      web: true,
      detail: "实际原话",
    },
    {
      time: 2,
      title: "fetch_content 完成",
      request: JSON.stringify({ urls }),
      web: true,
      detail: 'Use get_search_content({ responseId: "abc", urlIndex: 0 })',
    },
    {
      time: 3,
      title: "get_search_content 完成",
      request: JSON.stringify({ responseId: "abc", urlIndex: 1 }),
      web: true,
      detail: "实际原话",
    },
  );
  record(t, {
    sources: urls.map((url, i) => ({
      ...source,
      id: "S" + i,
      url,
      quote: "实际原话",
    })),
  });
  assert.deepEqual(
    t.sources.map((s) => s.verified),
    [false, true],
  );
});
test("同一引用仅大小写不同可链接，无法解析的引用仍拒绝", (ctx) => {
  const { t, calls } = harness(ctx);
  record(t, data);
  const { receive } = calls[0];
  const body = "下降20% [S1](#s1) [C1](#c1)";
  receive({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "stop",
      content: [{ type: "text", text: body }],
    },
  });
  receive({ type: "agent_settled" });
  assert.equal(t.state, "已完成");
  assert.equal(t.reports[0].original, body);
  t.report += " [S2](#s2)";
  assert.ok(issues(t).length > 0);
});
test("观点链接自动补充登记的证据索引，缺失来源仍然失败", (ctx) => {
  const { t, calls } = harness(ctx);
  record(t, data);
  const { receive } = calls[0];
  receive({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "stop",
      content: [{ type: "text", text: "下降20% [C1](#C1)" }],
    },
  });
  receive({ type: "agent_settled" });
  assert.match(t.report, /\[S1\]\(#S1\)/);
  t.sources = [];
  assert.ok(issues(t).length > 0);
});
test("规范化枚举值和 Markdown 百分号转义，原文和城市数字保持严格匹配", (ctx) => {
  const { t } = harness(ctx);
  t.context = "2025年新增21\\%";
  record(t, {
    nodes: [{ ...node, state: "進行中" }],
    sources: [
      { ...source, quote: "新增21%" },
      { ...source, id: "S2", quote: "新增21人%" },
    ],
  });
  assert.equal(t.nodes[0].state, "进行中");
  assert.equal(t.sources[0].verified, true);
  assert.equal(t.sources[1].verified, false);
});
test("修改资料标题保留结论，换掉证据则传递复核", (ctx) => {
  const { t } = harness(ctx);
  const b = { ...claim, id: "C2", support: [], depends: ["C1"] };
  record(t, { ...data, claims: [claim, b] });
  record(t, { sources: [{ ...source, title: "新版标题" }] });
  assert.deepEqual(t.stale, []);
  record(t, { sources: [{ ...source, quote: "同一调查" }] });
  assert.deepEqual(t.stale, ["C1", "C2"]);
});
test("撤回判断后仍采纳其结论会被拒绝，旧版和仍成立的事实不被覆盖", (ctx) => {
  const { t } = harness(ctx);
  const assumption = {
    ...claim,
    id: "C2",
    kind: "假设",
    text: "初级岗位受到额外冲击",
    depends: ["C1"],
    state: "暂定",
  };
  const advice = {
    ...claim,
    id: "C3",
    kind: "建议",
    text: "停止校招",
    depends: ["C2"],
  };
  record(t, { ...data, claims: [claim, assumption, advice] });
  t.report = "初级下降20% [S1](#S1)";
  record(t, {
    claims: [{ ...assumption, state: "撤回", change: "补入整体招聘计划" }],
  });
  assert.deepEqual(t.stale, ["C3"]);
  assert.ok(issues(t).some((i) => i.includes("已撤回")));
  record(t, {
    claims: [{ ...advice, state: "撤回", change: "提前停止校招的依据失效" }],
  });
  assert.deepEqual(issues(t), []);
  assert.equal(latest(t.claims)[0].state, "成立");
  assert.equal(t.claims[1].state, "暂定");
  assert.equal(t.claims.at(-1).state, "撤回");
});
test("在工具出错或中断后保留可核查成果", (ctx) => {
  const { app, t, calls } = harness(ctx);
  const { receive } = calls[0];
  receive({
    type: "tool_execution_start",
    toolCallId: "1",
    toolName: "write",
    args: { path: "research.json", content: JSON.stringify(data) },
  });
  receive({
    type: "tool_execution_end",
    toolCallId: "1",
    toolName: "write",
    isError: false,
  });
  receive({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "error",
      errorMessage: "模型连接失效",
    },
  });
  receive({ type: "agent_settled" });
  assert.equal(t.state, "故障");
  assert.equal(t.answer, data.answer);
  assert.equal(t.sources[0].verified, true);
  app.action(t, { action: "resume" });
  assert.ok(calls[1].sent[0][1].includes(data.answer));
});
test("5小时限额停止计时，重新打开后手动切换模型并继续原研究", (ctx) => {
  const { app, calls, t, reload } = harness(ctx);
  record(t, data);
  calls[0].receive({
    type: "message_start",
    message: { role: "assistant", provider: "a", model: "one" },
  });
  calls[0].receive({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "error",
      errorMessage: "You've hit your usage limit. Try again in 5 hours.",
    },
  });
  assert.equal(t.state, "故障");
  assert.equal(t.quota, true);
  assert.ok(calls[0].killed);
  const restored = reload(),
    task = restored.tasks.get(t.id);
  assert.equal(remaining(task, Date.now() + 5 * 3600000), t.left);
  assert.equal(task.selection, "a/one");
  assert.equal(calls.length, 1);
  restored.action(task, { action: "resume", selection: "b/two" });
  assert.equal(calls[1].selection, "b/two");
  assert.equal(task.state, "研究中");
  assert.equal(task.answer, data.answer);
  assert.equal(task.error, "");
  assert.equal(task.left, t.left);
  assert.ok(calls[1].sent[0][1].includes(data.answer));
});
test("报告整理遇到429后原模型可手动恢复，仍禁止探索", (ctx) => {
  const { app, calls, t } = harness(ctx);
  app.action(t, { action: "pause" });
  app.action(t, { action: "resume", selection: "provider/x" });
  app.action(t, { action: "finish" });
  calls[2].receive({
    type: "auto_retry_start",
    errorMessage: "HTTP 429 Too Many Requests",
  });
  assert.equal(t.state, "故障");
  app.action(t, { action: "resume" });
  assert.equal(t.state, "整理中");
  assert.equal(calls[3].selection, "provider/x");
  assert.equal(calls[3].offline, true);
  assert.equal(t.started, null);
});
test("已核实的竞争推论可反驳建议，但循环推论和无来源观点不可作证", (ctx) => {
  const { t } = harness(ctx);
  const b = { ...claim, id: "C2", kind: "推论", support: [], depends: ["C1"] };
  const c = {
    ...claim,
    id: "C3",
    kind: "建议",
    against: ["C2"],
    depends: ["C1", "C2"],
  };
  record(t, { ...data, claims: [claim, b, c] });
  t.report = "结论 [S1](#S1)";
  assert.deepEqual(issues(t), []);
  record(t, { claims: [{ ...b, depends: ["C3"] }, c] });
  assert.ok(issues(t).some((x) => x.includes("C2 未匹配")));
});
function settle(call, body = "下降20% [S1](#S1)") {
  call.receive({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "stop",
      content: [{ type: "text", text: body }],
      usage: { totalTokens: 11 },
    },
  });
  call.receive({ type: "agent_settled" });
}
function pair(ctx, mode = "E") {
  const h = harness(ctx);
  const g = h.app.create({
    question: h.t.question,
    mode,
    selection: "p/main",
    peer: "p/peer",
    judge: "p/judge",
    minutes: 10,
    offline: true,
  });
  const [a, b] = g.ids.map((id) => h.app.tasks.get(id));
  return { ...h, g, a, b };
}
const audit = {
  assessment: "两份均使用100作分母",
  refs: ["A/C1", "B/C1"],
  objections: [{ refs: ["B/C1"], problem: "分母是否一致", test: "核对原记录" }],
};
test("匿名材料隔离，异常引用阻断盲审，复核用独立证据裁决", (ctx) => {
  const { app, calls, g, a, b, reload } = pair(ctx);
  assert.equal(calls[1].sent[0][1], calls[2].sent[0][1]);
  assert.equal(calls[2].selection, "p/peer");
  for (const [i, t] of [a, b].entries()) {
    record(t, data);
    settle(calls[i + 1]);
    app.tick();
  }
  assert.equal(calls[3].selection, "p/judge");
  assert.equal(calls[3].offline, true);
  assert.doesNotMatch(calls[3].sent[0][1], /p\/main|p\/peer|pi.jsonl/);
  settle(calls[3], JSON.stringify({ ...audit, refs: ["A/C1", "B/C9"] }));
  app.tick();
  assert.equal(app.view(g).state, "研究中");
  assert.equal(g.ids.length, 3);
  assert.match(calls[3].sent[1][1], /盲审必须覆盖/);
  settle(calls[3], JSON.stringify(audit));
  app.tick();
  assert.match(calls[4].sent[0][1], /D1/);
  const f = app.tasks.get(g.ids[3]);
  assert.equal(f.sources.length, 0);
  record(f, {
    ...data,
    resolutions: [{ id: "D1", status: "驳回", claim: "C1", result: "分母100" }],
  });
  settle(calls[4]);
  app.tick();
  assert.equal(app.view(g).verification, "异议已逐项裁决");
  const next = reload();
  next.tick();
  assert.equal(next.view(next.tasks.get(g.id)).disputes[0].status, "驳回");
  assert.equal(calls.length, 5);
});
test("交付不能覆盖未决异议，匿名材料不算用户证据", (ctx) => {
  const { app, calls, g, a, b } = pair(ctx);
  record(a, data);
  record(b, data);
  settle(calls[1]);
  settle(calls[2]);
  app.tick();
  settle(calls[3], JSON.stringify(audit));
  app.tick();
  const f = app.tasks.get(g.ids[3]);
  record(f, { ...data, sources: [{ ...source, quote: "分母是否一致" }] });
  assert.equal(f.sources[0].verified, false);
  record(f, data);
  settle(calls[4]);
  app.tick();
  assert.equal(app.view(g).state, "已完成");
  assert.equal(app.view(g).verification, "仍有未决异议");
  app.action(g, { action: "revisit", minutes: 5 });
  assert.equal(app.view(g).state, "研究中");
  assert.match(calls[5].sent[0][1], /D1/);
  assert.equal(g.ids.length, 4);
});
test("双路冻结恢复、延时与限额切换保留已交付结果", (ctx) => {
  const { app, calls, g, a, b } = pair(ctx, "C");
  app.action(g, { action: "pause" });
  assert.equal(app.view(g).state, "暂停");
  app.action(g, { action: "resume" });
  assert.equal(calls[4].selection, "p/peer");
  record(a, data);
  settle(calls[3]);
  calls[4].close("429 quota exceeded");
  assert.ok(app.view(g).quota);
  app.action(g, { action: "extend", minutes: 2 });
  app.action(g, { action: "resume", selection: "p/other" });
  assert.equal(calls[5].selection, "p/other");
  assert.equal(a.selection, "p/main");
  record(b, data);
  settle(calls[5]);
  app.tick();
  assert.equal(g.ids.length, 2);
  assert.equal(app.view(g).total, 720000);
});
test("独立分支无旧结论或旧文件，用户提前结束不启动盲审", (ctx) => {
  const { app, t, calls, g, a, b } = pair(ctx);
  record(t, { ...data, answer: "旧结论" });
  const child = app.create({ parent: t.id, independent: true, minutes: 2 });
  assert.equal(child.claims.length, 0);
  assert.doesNotMatch(calls[3].sent[0][1], /旧结论/);
  app.action(g, { action: "finish" });
  record(a, data);
  record(b, data);
  settle(calls[4]);
  settle(calls[5]);
  app.tick();
  assert.equal(g.ids.length, 2);
  assert.equal(app.view(g).verification, "未完成盲审");
  app.action(g, { action: "completeReview", minutes: 5 });
  assert.equal(g.ids.length, 3);
});
test("单路遇限可单独恢复，另一会话持续运行", (ctx) => {
  const { app, calls, g, a, b } = pair(ctx);
  calls[2].close("429 quota exceeded");
  assert.equal(app.view(g).state, "研究中");
  assert.equal(b.state, "故障");
  app.action(b, { action: "resume", selection: "p/other" });
  assert.equal(b.selection, "p/other");
  assert.equal(a.selection, "p/main");
  assert.equal(calls.length, 4);
  assert.equal(calls[1].killed, undefined);
});
test("复算异常随匿名候选提交，单会话原地纠错并保留版本", (ctx) => {
  const { app, calls, g, a, b, t } = pair(ctx);
  for (const x of [a, b, t]) record(x, data);
  settle(calls[0], "下降20% [S1](#S1)，2+2=5");
  assert.equal(t.state, "研究中");
  assert.match(calls[0].sent[1][1], /左侧复算为 4/);
  settle(calls[0], "下降20% [S1](#S1)，2+2=4");
  assert.equal(t.state, "已完成");
  assert.equal(t.reports.length, 2);
  assert.equal(t.reports[0].issues.length, 1);
  settle(calls[1], "下降20% [S1](#S1)，2+2=5");
  settle(calls[2]);
  app.tick();
  assert.equal(g.ids.length, 3);
  assert.match(calls[3].sent[0][1], /"computed":4/);
});
test("反方观点不必同时是前提，不能冒充原始证据", (ctx) => {
  const { t } = harness(ctx);
  record(t, {
    ...data,
    claims: [claim, { ...claim, id: "C2", against: ["C1"] }],
  });
  t.report = "结论 [S1](#S1)";
  assert.deepEqual(issues(t), []);
  record(t, { claims: [{ ...claim, id: "C2", support: ["C1"] }] });
  assert.ok(issues(t).length);
});
test("纠错遇限后只在手动恢复时继续，交接时不再唤醒", (ctx) => {
  const { app, t, calls } = harness(ctx);
  settle(calls[0], "缺报告");
  calls[0].close("429 quota exceeded");
  assert.equal(t.state, "故障");
  app.tick();
  assert.equal(calls.length, 1);
  app.action(t, { action: "resume" });
  assert.match(calls[1].sent[0][1], /交付检查发现/);
  app.action(t, { action: "finish" });
  settle(calls[2], "仍无依据");
  assert.equal(calls[2].sent.length, 1);
  assert.equal(t.state, "已结束（有缺口）");
  assert.throws(() => app.action(t, { action: "resume" }));
});
