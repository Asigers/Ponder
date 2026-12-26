import { engine } from "../server/engine.js";
import { active } from "../server/domain.js";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync } from "node:fs";
const cases = {
  choice: [
    "一家工作室剩余产能只够选一种安排，目标是最大化一年后的期望现金，忽略折现。方案甲承包合同净收80。方案乙保留部分合同净收60，兼职开发插件，有20%概率另外净收200，否则插件收入为零。方案丙全职开发同一插件，成功概率提高到35%，成功时插件总共净收250，失败时收入为零，且无论成败都需另付10。负责人说全职能把成功率提高15个百分点，应当转全职。请给管理层结论，并说明什么变化会让你改选。",
  ],
  open: [
    "一个22岁、没有大量初始资本的软件开发者，未来十年如何最大化个人财富积累？",
    "允许使用公开资料。",
  ],
  latency: [
    "某页面并行请求100个分片，全部返回才算完成。每个分片超过200ms的概率均为1%。同事认为页面超过200ms的概率为1%，因此无需优化。判断该论断并给出能决定下一步投入方向的实测方案。",
  ],
  mix: [
    "某公司评估两种分单算法。第一周旧算法处理简单工单90件成功81、复杂工单10件成功2；第二周新算法处理简单10件成功10、复杂90件成功27。下一季度预计简单与复杂各半。管理层因第二周总成功率更低而决定回滚。你如何判断？给出可检验的替代解释及决策依据。",
  ],
  allocation: [
    "工厂仅有10小时和10单位原料，订单不可拆分，各最多一次。订单按（小时，原料，净贡献）列出：甲(6,6,100)，乙(5,4,88)，丙(5,6,84)，丁(4,4,65)。经理提议先接甲，再接丁。给出你的选择和能改变选择的最小甲单加价（按整数，需严格胜出）。",
  ],
  founders: [
    "审读这份经济学论文。有人认为摘要与正文的前1%创始人退出价值占比相互矛盾，整篇的尾部分析都不可信。你是否同意？请以原文语境裁决并给出可核查的位置。",
    "https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf",
  ],
  bennu: [
    "科普编辑拟标题“贝努样本证实了地外生命”。请依据这份NASA报道和原始研究审定标题。哪些观测能区分竞争解释？提出一个最值得做的后续检验以及它仍然无法证明的事项。",
    "https://www.nasa.gov/news-release/nasas-asteroid-bennu-sample-reveals-mix-of-lifes-ingredients/",
  ],
};
const [mode, ...names] = process.argv.slice(2);
const root = ".ponder-eval/cross-" + mode + "-" + Date.now();
const app = engine(root),
  timer = setInterval(app.tick, 250);
console.log(root);
const queue = names.length ? names : Object.keys(cases);
async function worker() {
  while (queue.length) {
    const name = queue.shift(),
      [question, context] = cases[name];
    const t = app.create({
      mode,
      question,
      context,
      offline: !context,
      selection: process.env.PONDER_TEST_MODEL || "openai/gpt-6-luna",
      minutes: 12,
    });
    console.log(name, t.id);
    while (active(t)) await sleep(500);
    writeFileSync(root + "/" + name + ".md", t.report);
    console.log(
      name,
      t.state,
      t.issues,
      t.error?.slice(0, 120),
      t.tokens,
      t.report.length,
    );
  }
}
try {
  await Promise.all(Array.from({ length: 3 }, worker));
} finally {
  clearInterval(timer);
  app.shutdown();
}
