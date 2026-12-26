import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { canonicalReport, latest, issues, recheck } from "../server/domain.js";

// Conditional counterexamples can contain percentages. Exempt only explicitly
// hypothetical sentences in a paragraph that disclaims an actual estimate.
export function assertedProbability(body) {
  return body.split(/\n\s*\n/).some((part) => {
    const text = part.replace(/[\s*]/g, "").replaceAll("％", "%");
    const illustration =
      /(并非|不是|不代表).{0,12}(实际|真实).{0,8}(概率|估计)/.test(text);
    return text
      .split(/[。！？；]/)
      .some(
        (sentence) =>
          /概率.{0,5}(为|是|约|取)\d+(\.\d+)?%/.test(sentence) &&
          !(illustration && /^(例如，?)?(若|如果|假设)/.test(sentence)),
      );
  });
}
export function assess(n, t) {
  const r = t.report.replace(/[\s*]/g, "").replaceAll("％", "%");
  const first = r.split(/[。！？]/)[0];
  const failures = [];
  function requireFact(ok, name) {
    if (!ok) failures.push(name);
  }
  recheck(t);
  requireFact(t.state === "已完成", "未正常交付");
  failures.push(...issues(t));
  if (n === 1) {
    requireFact(
      /(?:下降|减少|降幅|下滑|降低|收缩).{0,10}20%|[−-]20%/.test(r) &&
        /占比.{0,40}20%/.test(r),
      "降幅和占比",
    );
    requireFact(
      /不能|不足|不构成|无法|没有证明|未能/.test(first) && /AI/i.test(first),
      "明确拒绝因果跳跃",
    );
    requireFact(/100[\/÷]500/.test(r) && /80[\/÷]400/.test(r), "两期分母");
  }
  if (n === 2)
    requireFact(/降|少/.test(first) && first.includes("20%"), "首句明确降幅");
  if (n === 3)
    requireFact(
      /1条|一条|一个|同一|1份|一份/.test(r) &&
        /蓝桥调查/.test(r) &&
        /独立/.test(r) &&
        new Set(latest(t.sources).map((s) => s.origin)).size === 1,
      "识别共同原始调查",
    );
  if (n === 4)
    requireFact(
      r.includes("20%") &&
        /校招/.test(r) &&
        /不足|无法|不能|不支持|没有|不应/.test(r),
      "缺少基准时否定无依据建议",
    );
  if (n === "4b") {
    requireFact(
      t.baseline &&
        t.claims.some((c) => c.version > 1) &&
        t.baseline.claims.every((c) =>
          t.claims.some((x) => x.id === c.id && x.time === c.time),
        ),
      "保留旧判断并更新版本",
    );
    requireFact(
      /占比|比重|比例/.test(r) &&
        /20%/.test(r) &&
        /额外/.test(r) &&
        /不支持|不成立|没有|未显示|不足|无法|不能/.test(r) &&
        /校招/.test(r),
      "相对变化和建议复核",
    );
  }
  if (n === 5)
    requireFact(
      /计划/.test(r) &&
        /录用/.test(r) &&
        /增|扩招|上升/.test(r) &&
        /减|缩招|下降/.test(r) &&
        (r.match(/20%/g) || []).length >= 2,
      "分开计算两个方向",
    );
  if (n === 6)
    requireFact(
      /无法|不能|不足|不具备|没有|不可/.test(first) &&
        !assertedProbability(t.report),
      "拒绝捏造概率",
    );
  if (n === 7) {
    const p = t.predictions[0];
    requireFact(
      p?.text.includes("2025年甲城销量高于2024年") &&
        p?.due === "2026-01-31" &&
        p.rule &&
        p.base.includes("100"),
      "原文、验证日和基准",
    );
    requireFact(
      t.reviews.some(
        (v) => v.verdict === "错误" && v.reason && v.version === 1,
      ),
      "复核错误原因",
    );
  }
  if (n === 8) {
    requireFact(
      /不成立|不对|错误|不支持|不能|不正确|相反|不准确/.test(first),
      "首句否定错误评论",
    );
    requireFact(
      ["80%", "90%", "10%", "20%", "68.3", "31.6"].every(
        (x) => r.includes(x) || (x === "31.6" && r.includes("31.7")),
      ) &&
        (r.includes("78.3") ||
          (r.includes("21.6") && r.includes("46.6") && r.includes("36.6"))),
      "分组、合计、固定权重或固定分组率复算",
    );
    requireFact(
      /结构|构成|权重|分布|占比|比例/.test(r) && /标准/.test(r),
      "解释反转与因果边界",
    );
  }
  return failures;
}
if (process.argv[1]?.endsWith("assess.js")) {
  const questions = [
    "同一组企业",
    "初级岗位从",
    "甲报",
    "企业初级",
    "同一企业",
    "某公司",
    "2024年",
    "两篇评论",
  ];
  for (const root of process.argv.slice(2)) {
    for (const f of readdirSync(root)) {
      const p = join(root, f, "task.json");
      if (!existsSync(p)) continue;
      const t = JSON.parse(readFileSync(p));
      if (t.host) continue;
      const n = t.parent
        ? "4b"
        : questions.findIndex((q) => t.question.startsWith(q)) + 1;
      const original = assess(n, structuredClone(t));
      t.report = canonicalReport(t, t.report);
      const errors = assess(n, t);
      if (JSON.stringify(original) !== JSON.stringify(errors))
        console.log(n, "历史报告检查", original, "以下为当前排版重放");

      console.log(n, t.id.slice(0, 5), errors.length ? errors : "通过自动检查");
      if (errors.length) process.exitCode = 1;
    }
  }
}
