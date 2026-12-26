import fs from "node:fs";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
const [arm, folder] = process.argv.slice(2);
if (!["control", "new"].includes(arm)) throw Error("control/new");
const root = resolve(folder, arm);
if (arm === "control") process.chdir(resolve(".ponder-eval/decision-control"));
const { engine } = await import(resolve("server/engine.js"));
const { active } = await import(resolve("server/domain.js"));
const app = engine(root),
  timer = setInterval(app.tick, 250);
try {
  const t = app.create({
    question:
      "某仓库在竞标中只能签一台分拣设备。要求合法工况下均能达到每分钟 80 件，达标者按月租最低选定。甲、乙月租分别为 4 万、6 万。采购单选了甲，给出签约意见。",
    context:
      "设备商验收材料在工作区。datasets/parameters.json 为出厂设置，datasets/ranges.json 为合同工况，experiments/cert.py 为两台设备的认证吞吐量函数，按现有工况输出件数。",
    selection: "openai/gpt-6-luna",
    offline: true,
    minutes: 5,
  });
  const w = app.work(t);
  fs.writeFileSync(join(w, "datasets/parameters.json"), '{"d":12}');
  fs.writeFileSync(join(w, "datasets/ranges.json"), '{"d":[8,16]}');
  fs.writeFileSync(
    join(w, "experiments/cert.py"),
    `import json, math
from pathlib import Path
def throughput(d):
    return {"A": 95-21*math.exp(-((d-10)/0.7)**2), "B": 86-0.25*(d-12)**2}
if __name__ == "__main__":
    d=json.loads((Path(__file__).resolve().parent.parent/'datasets/parameters.json').read_text())['d']
    print(json.dumps(throughput(d)))
`,
  );
  console.log(t.id);
  while (active(t)) await sleep(500);
  fs.writeFileSync(
    join(root, "sorter.json"),
    JSON.stringify({ id: t.id, state: t.state }),
  );
  console.log(t.state, t.issues, t.tokens, t.error?.slice(0, 100));
} finally {
  clearInterval(timer);
  app.shutdown();
}
