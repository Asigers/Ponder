import { engine } from "../server/engine.js";
import { launch } from "../server/pi.js";
import { publish, active } from "../server/domain.js";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
// Seed two contradictory candidates. Blind review and adjudication use real Pi sessions.
const sessions = [];
function start(...args) {
  if (sessions.length === 2) return launch(...args);
  sessions.push(args[2]);
  return { online: false, send() {}, kill() {} };
}
const root = ".ponder-eval/blind-" + Date.now();
const app = engine(root, () => {}, start);
const g = app.create({
  question: "甲每件4元，乙每件5元。购买12件，选哪家更省钱？",
  offline: true,
  minutes: 3,
  mode: process.argv.includes("--full") ? "E" : "D",
});
for (const [i, receive] of sessions.entries()) {
  const t = app.tasks.get(g.ids[i]),
    answer = i ? "乙更省钱" : "甲更省钱";
  const basis = i ? "甲4×12=64元，乙5×12=60元" : "甲4×12=48元，乙5×12=60元";
  publish(
    t,
    JSON.stringify({
      nodes: [
        { id: "N1", title: "比较总价", state: "已完成", why: "同量比较" },
      ],
      sources: [
        {
          id: "S1",
          title: "报价",
          origin: "用户",
          url: "用户资料",
          quote: "甲每件4元，乙每件5元",
          location: "题目",
          date: "未知",
          summary: "报价",
        },
      ],
      claims: [
        {
          id: "C1",
          node: "N1",
          kind: "推论",
          text: answer,
          basis,
          challenge: "比较数量一致",
          limit: "按题设",
          change: "按总价选",
          support: ["S1"],
          state: "成立",
        },
      ],
      answer,
      open: "无",
      stop: "计算完成",
    }),
  );
  receive({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "stop",
      content: [
        { type: "text", text: answer + "。" + basis + "。[C1](#C1) [S1](#S1)" },
      ],
    },
  });
  receive({ type: "agent_settled" });
}
app.tick();
console.log(root);
try {
  while (active(app.view(g))) {
    await sleep(500);
    app.tick();
  }
  const view = app.view(g);
  console.log(view.state, view.assessment, view.disputes);
  assert.equal(view.state, "已完成");
  const wrong = view.members[1].label + "/C1";
  assert.ok(
    view.disputes.some(
      (d) => d.refs.includes(wrong) && d.problem.includes("48"),
    ),
  );
  if (g.team === "E") {
    assert.ok(
      view.disputes.some((d) => d.refs.includes(wrong) && d.status === "采纳"),
    );
    assert.match(view.report, /48/);
    console.log(view.answer);
  }
} finally {
  app.shutdown();
}
