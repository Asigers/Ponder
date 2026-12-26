import { engine } from "../server/engine.js";
import { active } from "../server/domain.js";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const [root, id, name] = process.argv.slice(2);
if (!root.startsWith(".ponder-eval/") || !/^[a-z0-9]+$/.test(name))
  throw Error("请指定评测目录、任务 ID 和题号");
const app = engine(root);
try {
  const t = app.tasks.get(id);
  if (!t || t.host || !["故障", "暂停"].includes(t.state))
    throw Error("不是可恢复的评测");
  await app.action(t, { action: "resume" });
  while (active(t)) {
    app.tick();
    await sleep(500);
  }
  console.log(t.id, t.state, t.quota, t.issues, t.error?.slice(0, 200));
  if (t.report) writeFileSync(join(root, name + ".md"), t.report);
  if (t.state !== "已完成") process.exitCode = 1;
} finally {
  app.shutdown();
}
