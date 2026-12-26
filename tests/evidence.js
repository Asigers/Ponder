// Export only public research results, never raw model sessions or private activity.
import {
  readFileSync,
  readdirSync,
  existsSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  canonicalReport,
  exportReport,
  recheck,
  issues,
} from "../server/domain.js";
const root = process.argv[2];
if (!root) throw Error("Provide a directory created by npm run eval");
const dest = join(root, "reports");
mkdirSync(dest, { recursive: true });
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
for (const dir of readdirSync(root)) {
  const file = join(root, dir, "task.json");
  if (!existsSync(file)) continue;
  const t = JSON.parse(readFileSync(file));
  const n = t.parent
    ? "4b"
    : ids.findIndex((q) => t.question.startsWith(q)) + 1;
  if (!n || !t.report || !t.offline || !["待补全", "已完成"].includes(t.state))
    continue;
  t.report = canonicalReport(t, t.report);
  recheck(t);
  t.issues = issues(t);
  writeFileSync(join(dest, n + ".md"), exportReport(t) + "\n");
}
