import fs from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { engine } from "../server/engine.js";
import { active } from "../server/domain.js";
const root = ".ponder-eval/probe-smoke-" + Date.now(),
  app = engine(root),
  timer = setInterval(app.tick, 250);
try {
  const t = app.create({
    question:
      "验证本机实验环境。用 compute_bash 运行 python ../experiments/example.py 并告诉我原始输出。",
    selection: "openai/gpt-6-luna",
    offline: true,
    minutes: 3,
  });
  const w = app.work(t);
  fs.writeFileSync(join(w, "datasets/parameters.json"), '{"q":3}');
  fs.writeFileSync(join(w, "datasets/ranges.json"), '{"q":[1,12]}');
  fs.writeFileSync(
    join(w, "experiments/example.py"),
    `import json
q=json.load(open('../datasets/parameters.json'))['q']
print(json.dumps({"X":q*3,"Y":q+10}))
`,
  );
  console.log(root, t.id);
  while (active(t)) await sleep(500);
  console.log(
    t.state,
    t.error,
    t.probes?.map((x) => [x.id, x.runs.length, x.crossings]),
    t.report.slice(0, 160),
  );
  assert.ok(
    t.observations.some((o) =>
      o.data.计算观测?.some((x) =>
        x.数值排序变化.some((y) => y.interval[0] <= 5 && y.interval[1] >= 5),
      ),
    ),
  );
} finally {
  clearInterval(timer);
  app.shutdown();
}
