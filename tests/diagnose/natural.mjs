import fs from "node:fs";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { engine } from "../../server/engine.js";
import { launch } from "../../server/pi.js";
import { active, remaining } from "../../server/domain.js";
const models = {
  D: "volcengine-coding-plan/deepseek-v4.1-flash-economy",
  G: "openai/gpt-6-luna",
};
const questions = {
  car: "根据 R 自带的 mtcars 数据，把自动挡汽车改成手动挡，平均每加仑燃油能多跑多少英里？",
  sun: "按北半球的天文季节划分，夏季和冬季哪个季节整个地球从太阳接收的总辐射能量更多？忽略大气。",
};
const [arm, rep] = process.argv.slice(2);
for (const key of rep === "1" ? ["sun", "car"] : ["car", "sun"]) {
  const dir = resolve(".ponder-eval/diagnose/N-" + key + arm + rep);
  if (fs.existsSync(dir)) continue;
  const blocked = [],
    steers = [];
  let t,
    stop = false;
  const app = engine(
    dir,
    () => {},
    (...args) => {
      const master = args[5].delegate;
      if (master && t?.closing)
        return {
          online: true,
          kill() {},
          send() {
            stop = true;
          },
        };
      const rpc = launch(...args);
      let sent = false;
      return {
        ...rpc,
        send(type, ...rest) {
          if (type === "prompt" && sent) {
            blocked.push(type);
            if (master) stop = true;
            return;
          }
          if (type === "steer") steers.push(rest[0]?.slice(0, 45));
          if (type === "prompt") sent = true;
          rpc.send(type, ...rest);
        },
      };
    },
  );
  t = app.create({
    question: questions[key],
    minutes: 8,
    selection: models[arm],
    offline: false,
    parallel: false,
  });
  console.log(dir, t.id);
  while (active(t) && !stop && !t.closing && remaining(t) > 300)
    await sleep(100);
  if (t.state === "研究中") app.action(t, { action: "pause" });
  app.shutdown();
  const p = join(dir, t.id, "pi.jsonl"),
    messages = fs.existsSync(p)
      ? fs.readFileSync(p, "utf8").trim().split("\n").map(JSON.parse)
      : [];
  const row = {
    key,
    arm,
    rep,
    id: t.id,
    question: t.question,
    model: t.selection,
    state: t.state,
    error: t.error,
    answers: t.history.map((h) => h.answer),
    tokens: t.tokens,
    children: t.children,
    report: t.reports[0]?.original,
    issues: t.issues,
    blocked,
    steers,
    users: messages.filter((e) => e.message?.role === "user").length,
    tools: messages
      .filter((e) => e.message?.role === "toolResult")
      .map((e) => [e.message.toolName, e.message.isError]),
  };
  fs.writeFileSync(join(dir, "result.json"), JSON.stringify(row, null, 2));
  console.log(key, arm, rep, t.state, t.error, t.reports.length);
}
