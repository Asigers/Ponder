// Re-evaluate saved, unmodified Pi deliveries with today's citation resolver.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { assess } from "./assess.js";
import { canonicalReport, issues, recheck } from "../server/domain.js";
const ids = [
  "同一组企业",
  "初级岗位从",
  "甲报",
  "企业初级",
  "同一企业",
  "某公司",
  "2024年",
  "两篇评论",
];
const results = new Map();
for (const root of process.argv.slice(2)) {
  for (const dir of readdirSync(root)) {
    const read = (name) => readFileSync(join(root, dir, name), "utf8");
    if (!existsSync(join(root, dir, "task.json"))) continue;
    const t = JSON.parse(read("task.json"));
    const n = t.parent
      ? "4b"
      : ids.findIndex((q) => t.question.startsWith(q)) + 1;
    const m = read("pi.jsonl")
      .trim()
      .split("\n")
      .map(JSON.parse)
      .findLast((e) => e.message?.role === "assistant")?.message;
    if (!n || m?.stopReason !== "stop") {
      console.log(dir, "未交付");
      continue;
    }
    const raw = m.content
      .filter((x) => x.type === "text")
      .map((x) => x.text)
      .join("\n");
    t.report = canonicalReport(t, raw);
    recheck(t);
    const defects = issues(t);
    const old = t.state;
    t.state = defects.length ? "待补全" : "已完成";
    const failures = assess(n, t);
    console.log(
      n,
      dir.slice(0, 6),
      "原状态",
      old,
      "解析后",
      failures.length ? failures : "通过",
    );
    results.set(n, failures);
  }
}
if (results.size !== 9 || [...results.values()].some((x) => x.length))
  process.exitCode = 1;
