import { engine } from "../server/engine.js";
import { decision } from "./fixture.js";
import { checkDecision } from "./check-decision.js";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { active } from "../server/domain.js";
const root = ".ponder-eval/compare-" + Date.now();
const app = engine(root);
const modes = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["A", "B", "C", "D", "E"];
console.log(root);
const runs = modes.map((mode) => app.create({ ...decision, mode }));
const timer = setInterval(app.tick, 250);
function score(t) {
  let failure = "";
  try {
    checkDecision(t.report);
  } catch (e) {
    failure = e.message;
  }
  return {
    id: t.id,
    role: t.role,
    state: t.state,
    model: t.selection,
    tokens: t.tokens,
    characters: t.report.length,
    computations: t.events.filter((e) => e.tool === "compute_bash" && !e.error)
      .length,
    screen: failure || "终值与门槛数字齐全",
    issues: t.issues,
    arithmeticMismatches: t.calculationErrors,
  };
}
try {
  while (runs.some((t) => active(app.view(t)))) await sleep(500);
  for (const g of runs) {
    const t = app.view(g);
    const children = g.ids?.map((id) => app.tasks.get(id)) || [g];
    const result = {
      mode: g.mode,
      elapsedMs: t.total - t.left,
      verification: t.verification,
      disputes: t.disputes,
      reports: children.map((x) =>
        x.role === "盲审"
          ? { assessment: x.answer, state: x.state, tokens: x.tokens }
          : score(x),
      ),
    };
    writeFileSync(
      root + "/" + g.mode + ".json",
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result));
    if (t.state !== "已完成") process.exitCode = 1;
  }
} finally {
  clearInterval(timer);
  app.shutdown();
}
