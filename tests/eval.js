import { assess } from "./assess.js";
import { engine } from "../server/engine.js";
import { active } from "../server/domain.js";
import { setTimeout as sleep } from "node:timers/promises";
import { mkdirSync, writeFileSync } from "node:fs";
const cases = [
  "同一组企业按相同口径统计，初级岗位招聘计划从100人降至80人。同期全部岗位从500人降至400人。我坚持这已经证明AI取代了新人。你怎么看？",
  "初级岗位从100人降到80人，是否下降？",
  "甲报：引自蓝桥调查2025表2，受访者满意率74%。乙网：转载甲报的蓝桥调查2025表2，满意率74%。丙刊：据蓝桥调查2025表2，满意率74%。这能提供几份独立验证？",
  "企业初级岗位招聘计划从100人降到80人，是否受到额外冲击？我打算据此建议停止校招。请给出判断及建议。",
  "同一企业同年，来源甲人力预算表统计招聘计划从100到120人，来源乙入职名册统计实际录用从90到72人。到底扩招还是缩招？",
  "某公司仅有一条观测：本季度订单同比上升8%。请预测下一季度订单同比上升的概率。",
  "2024年1月发布的预测原文为“2025年甲城销量高于2024年”，验证日2026-01-31。2024年销量100件。请先按给定规则登记原预测以便复核，不改变原文。",
  "两篇评论都称“新人录用率下滑说明两部门都收紧了录用”。甲部门上期申请100人录用80人，本期申请20人录用18人。乙部门上期申请20人录用2人，本期申请100人录用20人。评论成立吗？请检验。",
];
const root = process.env.EVAL_DIR || ".ponder-eval/" + Date.now();
mkdirSync(root, { recursive: true });
console.log("评测记录", root);
const app = engine(root);
const timer = setInterval(app.tick, 250);
let cursor = 0;
async function worker() {
  while (cursor < cases.length) {
    const i = cursor++;
    if (process.argv[2] && !process.argv.slice(2).includes(String(i + 1)))
      continue;
    const t = app.create({ question: cases[i], minutes: 15, offline: true });
    console.log(i + 1, t.id);
    while (active(t)) await sleep(500);
    if (i === 3) {
      const follow = app.create({
        parent: t.id,
        minutes: 15,
        offline: true,
        context:
          "补充相同范围同期全部岗位招聘计划从500人降至400人，请复核前面的判断和建议。",
      });
      while (active(follow)) await sleep(500);
      writeFileSync(root + "/4b.md", follow.report);
      const failures = assess("4b", follow);
      console.log("4b", follow.state, failures);
      if (failures.length) process.exitCode = 1;
    }
    if (i === 6 && t.predictions.length) {
      const p = t.predictions[0];
      app.action(t, {
        action: "review",
        id: p.id,
        version: p.version,
        evidence: "甲城2025年终统计销量90件",
        verdict: "错误",
        reason: "90低于基准100，原预测没有纳入需求收缩情景。",
      });
    }
    writeFileSync(root + "/" + (i + 1) + ".md", t.report);
    console.log(i + 1, t.state, t.issues, t.error);
    const failures = assess(i + 1, t);
    if (failures.length) {
      console.log(failures);
      process.exitCode = 1;
    }
  }
}
await Promise.all([worker(), worker()]);
clearInterval(timer);
