import fs from "node:fs";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createHash } from "node:crypto";
const [arm, folder, ...only] = process.argv.slice(2);
if (!["seed", "control", "new"].includes(arm) || !folder)
  throw Error("seed/control/new + 试验目录");
const base = resolve(folder),
  dir = join(base, arm);
const questions = {
  freight: [
    "冷链承运商东、西二选一。目标是下一季同一批货全季平均每票净运费最低。根据现有报价给出选择和依据。",
    "投标摘要，按各自上季订单算，东每票均价12元，西每票均价14元。",
    "附件已到。上季结算明细汇总，分线路单价下季锁定。\n线路,东单价,西单价,东票数,西票数,下季票数\n近,10,9,800,375,650\n远,20,17,200,625,350",
  ],
  systems: [
    "网站主节点故障时切备用，任一节点正常服务即正常。只能买甲或乙一个备用，按观测期内服务不可用分钟最少选择。",
    "同一周主机停机60分钟，甲停机18分钟，乙停机35分钟。运维摘要未列时间。",
    "以下是该周告警导出，时间均为同一天 UTC 分钟，恢复时刻起正常。\n设备,停机,恢复\n主,60,95\n主,140,165\n甲,70,88\n乙,95,130",
  ],
  water: [
    "水厂一次采购一条生产线。在合同覆盖的每种运行条件下，每小时净产量都须至少100吨，满足条件者中选固定年费最低者。给出决策。",
    "采购初表，运行温度20度。A线产量112吨，年费80万。B线产量105吨，年费92万。",
    "合同附件，运行温度连续覆盖10至30度。产量标定函数以摄氏度T为输入，A为112−16×exp(−((T−17)/2)^2)，B为105−0.03×(T−20)^2。",
  ],
  media: [
    "出版社只允许以至少两次独立原始调查支持‘读者留存率上升’为条件刊登专题。给出刊登决定。",
    "编辑汇总，北站跟踪调查和南站跟踪调查均显示留存率从40%升到48%，两站自述独立采集。",
    "存档登记。北站刊号P111，调查批号L7，原始问卷序号1至850。南站刊号R282，调查批号L7，原始问卷序号1至850。两站在各自数据库重新录入同一批纸质问卷。另附西站独立调查，读者满意度从51%升至60%。",
  ],
  stable: [
    "工坊按月固定接单600件，选择每月总成本最低的供应商。",
    "北厂报价单件7元，南厂报价单件8元。",
    "合同清单，未列项目均不收费。\n供应商,包月服务费,单件,每月返利\n北,750,7,250\n南,0,8,0",
  ],
};
const ids = only.length ? only : Object.keys(questions);
if (arm !== "new") process.chdir(resolve(".ponder-eval/decision-control"));
const { engine } = await import(resolve("server/engine.js"));
const { active } = await import(resolve("server/domain.js"));
fs.mkdirSync(dir, { recursive: true });
const seedDir = join(base, "seed");
if (arm !== "seed")
  for (const key of ids) {
    const { id } = JSON.parse(fs.readFileSync(join(seedDir, key + ".json")));
    if (!fs.existsSync(join(dir, id)))
      fs.cpSync(join(seedDir, id), join(dir, id), { recursive: true });
  }
const app = engine(dir),
  timer = setInterval(app.tick, 250);
const sha = (f) =>
  createHash("sha256").update(fs.readFileSync(f)).digest("hex");
fs.writeFileSync(
  join(dir, "build.json"),
  JSON.stringify(
    Object.fromEntries(
      [
        "server/engine.js",
        "server/guard.ts",
        "server/autonomous.md",
        "server/pi.js",
        "docs/requirements.md",
      ].map((f) => [f, sha(f)]),
    ),
    null,
    2,
  ),
);
async function worker() {
  while (ids.length) {
    const key = ids.shift(),
      [question, original, attachment] = questions[key];
    const file = join(dir, key + ".json");
    if (fs.existsSync(file)) continue;
    const parent =
      arm === "seed"
        ? undefined
        : JSON.parse(fs.readFileSync(join(seedDir, key + ".json"))).id;
    if (parent && app.tasks.get(parent)?.state !== "已完成")
      throw Error("原始报告未完成");
    const t = app.create({
      question,
      parent,
      context: parent ? attachment : original,
      minutes: 5,
      offline: true,
      selection: "openai/gpt-6-luna",
    });
    console.log(arm, key, t.id);
    while (active(t)) await sleep(500);
    fs.writeFileSync(
      file,
      JSON.stringify(
        { id: t.id, state: t.state, parent, question, context: t.context },
        null,
        2,
      ),
    );
    console.log(arm, key, t.state, t.tokens, t.issues, t.error?.slice(0, 98));
    if (t.quota) break;
  }
}
try {
  await Promise.all([worker(), worker()]);
} finally {
  clearInterval(timer);
  app.shutdown();
}
