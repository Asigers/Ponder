import { engine } from "../server/engine.js";
import { active } from "../server/domain.js";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
const root = ".ponder-eval/fork-" + Date.now();
const app = engine(root);
const scope = process.argv[2] || "task";
const t = app.create({
  mode: "adaptive",
  minutes: 5,
  offline: true,
  question:
    "验证会话隔离与复算。请实际调用 subagent，通过 " +
    scope +
    (process.argv.includes("--background")
      ? " 使用默认后台执行，取回会话 ID 后用 waitFor 等待结果，"
      : " 指定 background=false 同步执行，") +
    "只委派‘独立计算17乘23，只返回结果’，自己使用隔离 Python 复算，再用一句话告诉我两者是否相同。",
});
console.log(root, t.id);
try {
  while (active(t)) {
    await sleep(500);
    app.tick();
  }
  console.log(t.state, t.report, t.error, app.detail(t).sessions);
  if (process.argv.includes("--background"))
    assert.ok(t.children.some((id) => app.tasks.get(id).background));
  assert.ok(
    t.children.length && t.calculations.length && t.report.includes("391"),
  );
} finally {
  app.shutdown();
}
