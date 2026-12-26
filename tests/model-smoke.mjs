import { engine } from "../server/engine.js";
import { launch } from "../server/pi.js";
import { active } from "../server/domain.js";
import { setTimeout as delay } from "node:timers/promises";
import fs from "node:fs";
import assert from "node:assert/strict";
const root = ".ponder-eval/fork-check-" + Date.now();
const app = engine(
  root,
  () => {},
  (...args) =>
    args[5].native
      ? launch(...args)
      : { online: false, answer() {}, kill() {}, send() {} },
);
const seed =
  ".ponder-eval/decision-study/seed/d737fb93-e7ab-4543-b622-2c12f2fc6133";
const t = app.create({
  selection: "openai/gpt-6-luna",
  offline: true,
  minutes: 3,
  question: "工坊按月固定接单600件，选择每月总成本最低的供应商。",
});
try {
  const d = root + "/" + t.id;
  fs.copyFileSync(seed + "/pi.jsonl", d + "/pi.jsonl");
  fs.copyFileSync(
    seed + "/work/findings/decision.json",
    d + "/work/findings/decision.json",
  );
  const { recordPoint } = await import("../server/models.js");
  recordPoint(d + "/work", t, "2bd4e1e6", "edit");
  fs.writeFileSync(d + "/work/notes/later.md", "later");
  app.action(t, { action: "fork", leaf: "2bd4e1e6" });
  const c = app.tasks.get(t.children[0]);
  while (active(c)) {
    await delay(300);
    app.tick();
  }
  console.log(root, c.state, c.error, c.report.slice(0, 90));
  assert(c.report.includes("北"));
  assert(!fs.existsSync(root + "/" + c.id + "/work/notes/later.md"));
  assert.equal(
    fs
      .readFileSync(root + "/" + c.id + "/pi.jsonl", "utf8")
      .trim()
      .split("\n")
      .map(JSON.parse)
      .filter((x) => x.message?.role === "user").length,
    1,
  );
} finally {
  app.shutdown();
}
