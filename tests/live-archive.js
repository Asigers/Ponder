import { launch } from "../server/pi.js";
import { engine } from "../server/engine.js";
import { active } from "../server/domain.js";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
const root = ".ponder-eval/archive-" + Date.now();
const app = engine(
  root,
  () => {},
  (...args) => {
    args[5].system =
      "验证工具。只用 fetch_content 读用户给出的公开网页，再用一句话报告存档路径。";
    return launch(...args);
  },
);
const t = app.create({
  mode: "adaptive",
  question: "https://example.org/",
  minutes: 2,
});
console.log(root);
try {
  while (active(t)) {
    await sleep(500);
    app.tick();
  }
  console.log(t.state, t.report, t.library.length, t.error);
  assert.ok(
    t.library.length === 1 && t.events.some((e) => e.tool === "original"),
  );
} finally {
  app.shutdown();
}
