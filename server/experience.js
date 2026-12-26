import { worldView } from "./worlds.js";
import fs from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { latest } from "./domain.js";
import { allowed, init } from "./workspace.js";
export function reviewCase(t, b) {
  const value = (k) => (typeof b[k] === "string" ? b[k].trim() : "");
  if (b.remove) {
    if (!t.cases?.some((x) => x.id === b.remove)) throw Error("没有该案例");
    t.cases = t.cases.filter((x) => x.id !== b.remove);
    return;
  }
  const ids = new Set(
    [
      ...latest(t.sources).filter((x) => x.verified),
      ...latest(t.claims),
      ...(t.calculations || []).filter((x) => !x.error),
      ...t.reviews,
    ].map((x) => x.id),
  );
  const ref = value("ref");
  if (!ids.has(ref)) throw Error("请选择已登记的核查依据");
  const fields = ["title", "initial", "finding", "evidence", "scope"];
  if (
    fields.some(
      (k) => !value(k) || value(k).length > (k === "title" ? 100 : 2000),
    )
  )
    throw Error("案例需填写标题、原判断、核查结果、依据和适用条件");
  const item = {
    id: randomUUID(),
    task: t.id,
    ref,
    reviewed: Date.now(),
    ...Object.fromEntries(fields.map((k) => [k, value(k)])),
  };
  if (b.shareExperiment) {
    const calc = t.calculations.find((c) => c.id === ref && !c.error);
    if (!calc) throw Error("请选择成功的计算作为依据");
    item.experiment = {
      alternatives: worldView(t).filter(
        (m) => m.id === ref || m.spec?.calculations?.includes(ref),
      ),
      revisions: (t.claims || [])
        .filter((x) => x.calculations?.includes(ref))
        .map(({ id, version, text, state, depends }) => ({
          id,
          version,
          text,
          state,
          depends,
        })),
      replay: b.shareInputs && calc.snapshot ? "case:" + item.id : undefined,
      command: calc.command,
      output: calc.output,
      inputs: calc.inputs,
      replays: (t.replays || []).filter((r) => r.id === ref),
      variations: t.stress?.find((s) => s.id === ref),
    };
  }
  (t.cases ??= []).push(item);
}
function grams(text) {
  const x = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
    .slice(0, 2000);
  return new Set([...x].slice(1).map((_, i) => x.slice(i, i + 2)));
}
export function prepareCases(work, t, tasks) {
  init(work);
  const dir = join(work, "cases");
  if (fs.lstatSync(dir).isSymbolicLink()) throw Error("案例目录异常");
  for (const name of fs.readdirSync(dir))
    if (/^[\da-f-]{36}\.json$|^index\.json$/.test(name))
      fs.rmSync(join(dir, name));
  t.caseIndex = [];
  if (t.host || !t.useCases) return;
  const query = grams(t.question + " " + t.context);
  for (const prior of tasks.values()) {
    if (prior.id === t.id || prior.host) continue;
    for (const item of prior.cases || []) {
      const path = "cases/" + item.id + ".json";
      if (!allowed(work, path) || !/^cases\/[\da-f-]{36}\.json$/.test(path))
        continue;
      const score = [...grams(item.title + item.scope + item.initial)].filter(
        (k) => query.has(k),
      ).length;
      t.caseIndex.push({
        replay: item.experiment?.replay,
        title: item.title,
        path,
        score,
        task: item.task,
        reviewed: item.reviewed,
      });
      fs.writeFileSync(join(work, path), JSON.stringify(item, null, 2), {
        mode: 0o600,
      });
    }
  }
  t.caseIndex.sort((a, b) => b.score - a.score || b.reviewed - a.reviewed);
  if (t.caseIndex.length)
    fs.writeFileSync(
      join(dir, "index.json"),
      JSON.stringify(t.caseIndex, null, 2),
    );
}
