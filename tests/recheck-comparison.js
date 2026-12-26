// Read-only post-run comparison, including runs captured before an oracle changed.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { checkDecision } from "./check-decision.js";
import { checks } from "../server/team.js";
const dir = process.argv[2];
if (!dir) throw Error("请指定 compare 目录");
const tasks = new Map();
for (const name of readdirSync(dir)) {
  const path = join(dir, name, "task.json");
  if (existsSync(path)) tasks.set(name, JSON.parse(readFileSync(path)));
}
for (const t of [...tasks.values()]
  .filter((x) => !x.owner)
  .sort((a, b) => a.mode.localeCompare(b.mode))) {
  const all = t.ids?.map((id) => tasks.get(id)) || [t];
  console.log(
    t.mode + " · " + all.reduce((n, x) => n + (x.tokens || 0), 0) + " tokens",
  );
  for (const x of all) {
    let result = x.state;
    if (x.audit) result = x.audit.assessment;
    else if (x.report) {
      try {
        checkDecision(x.report);
        result += "，终值和门槛已出现，未检出字面算式错误";
      } catch (err) {
        result += "，" + err.message;
      }
    }
    console.log(x.role || "单会话", x.id, result);
    for (const d of checks(x))
      console.log(d.id, d.problem, d.status, d.result || "");
  }
}
