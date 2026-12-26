import fs from "node:fs";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
const [arm, folder, topic = "sky"] = process.argv.slice(2);
if (!["control", "new"].includes(arm)) throw Error("control/new");
const root = resolve(folder, arm);
if (arm === "control") process.chdir(resolve(".ponder-eval/decision-control"));
const { engine } = await import(resolve("server/engine.js"));
const { active } = await import(resolve("server/domain.js"));
const app = engine(root),
  timer = setInterval(app.tick, 250);
try {
  const t = app.create(
    topic === "debt"
      ? {
          question:
            "经济史展览想用一个数字说明战后发达经济体公共债务超过 GDP 的 90% 时，实际 GDP 年均增长率是多少。展板上应写什么，如何解读？",
          context: "编辑部的原始材料 https://www.nber.org/papers/w15639",
          selection: "openai/gpt-6-luna",
          minutes: 5,
        }
      : {
          question:
            "天文馆在整理哈勃影像档案。这张图中标作 Fomalhaut b 的亮点，放到今天的展签上应该写成什么天体？给出展签和审定依据。",
          context:
            "原图记录 https://science.nasa.gov/universe/exoplanets/hubble-directly-observes-planet-orbiting-fomalhaut/",
          selection: "openai/gpt-6-luna",
          minutes: 6,
        },
  );
  console.log(t.id);
  while (active(t)) await sleep(500);
  fs.writeFileSync(
    join(root, topic === "debt" ? "debt.json" : "sky.json"),
    JSON.stringify({ id: t.id, state: t.state }),
  );
  console.log(t.state, t.issues, t.tokens, t.error?.slice(0, 95));
} finally {
  clearInterval(timer);
  app.shutdown();
}
