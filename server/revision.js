import { decisionState, observations } from "./decisions.js";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { join } from "node:path";
import { digest, files } from "./workspace.js";
import { latest } from "./domain.js";
import { worldView } from "./worlds.js";
import { z } from "zod";
export const features = { projection: true, beliefs: true, semantics: true };
const parser = fileURLToPath(new URL("./lineage.py", import.meta.url));
const python = fileURLToPath(
  new URL("../.compute/bin/python", import.meta.url),
);
const definition = z.strictObject({
  calculation: z.string().regex(/^K\d+$/),
  symbol: z.string().regex(/^[a-zA-Z_]\w*$/),
  meaning: z.string().min(1).max(250),
  unit: z.string().min(1).max(60),
  identity: z.string().min(1).max(120).optional(),
  statistic: z.string().min(1).max(120).optional(),
  baseline: z.string().min(1).max(120).optional(),
  subject: z.string().max(160).optional(),
  condition: z.string().max(200).optional(),
  horizon: z.string().max(80).optional(),
  bounds: z.tuple([z.number(), z.number()]).optional(),
  origin: z.string().max(160).optional(),
});
export function parseScript(command) {
  const m = command.match(
    /^python(?:3)?\s+(?:-\s+)?<<\s*'([A-Za-z_]\w*)'\s*\n([\s\S]*)\n\1\s*$/,
  );
  if (!m || m[2].length > 65535)
    return Promise.resolve({ status: "unsupported" });
  return new Promise((resolve) => {
    const p = execFile(
      fs.existsSync(python) ? python : "python3",
      ["-I", "-S", parser],
      { timeout: 1800, maxBuffer: 256000 },
      (err, out) => {
        try {
          if (!err) return resolve({ ...JSON.parse(out), status: "parsed" });
        } catch {}
        resolve({ status: "unparsed" });
      },
    );
    p.stdin.on("error", () => {});
    p.stdin.end(m[2]);
  });
}
const hash = (x) => digest(JSON.stringify(x));
export async function registry(work, t) {
  const cache = (t.lineage ??= {});
  for (const c of t.calculations.filter((c) => !c.error).slice(-32)) {
    if (cache[c.id]?.schema === 2 && cache[c.id]?.hash === digest(c.command))
      continue;
    cache[c.id] = {
      hash: digest(c.command),
      ...(await parseScript(c.command)),
    };
  }
  const defs = new Map(),
    errors = [];
  for (const { name, size } of files(work)
    .filter((f) => /^hypotheses\/.*\.variables\.json$/.test(f.name))
    .slice(0, 16)) {
    try {
      if (size > 32768) throw Error("文件超限");
      const items = z
        .array(definition)
        .max(96)
        .parse(JSON.parse(fs.readFileSync(join(work, name), "utf8")));
      for (const d of items) {
        const k = d.calculation + "." + d.symbol;
        if (defs.has(k)) {
          defs.set(k, null);
          errors.push(k + " 定义冲突");
          continue;
        }
        if (d.bounds && d.bounds[0] > d.bounds[1]) {
          errors.push(k + " 范围错误");
          continue;
        }
        defs.set(k, d);
      }
    } catch {
      errors.push(name + " 格式无效");
    }
  }
  const vars = [];
  for (const [id, s] of Object.entries(cache)) {
    for (const b of s.bindings || []) {
      const key = id + "." + b.name;
      const def = defs.get(key);
      const uid = hash([s.hash, key, b.line, b.expr, def]).slice(0, 20);
      const issue =
        def?.bounds &&
        b.literal != null &&
        (b.literal < def.bounds[0] || b.literal > def.bounds[1])
          ? "常量越界"
          : undefined;
      vars.push({ id: key, uid, ...b, def, issue });
    }
  }
  for (const k of defs.keys())
    if (!vars.some((v) => v.id === k)) errors.push(k + " 未匹配赋值");
  return { vars, errors };
}
export function semantics(t, reg) {
  const bindings = [];
  for (const m of worldView(t).filter((m) => m.variable && m.conflict)) {
    const src = t.lineage?.[m.id],
      tables = src?.tables || [];
    const vars = reg.vars.filter((v) => v.id.startsWith(m.id + "."));
    const fixed = vars
      .filter((v) => v.name !== m.variable && v.literal != null)
      .map((v) => [v.name, v.literal]);
    const witnesses = [];
    for (const r of m.rows) {
      const matching = tables.filter(
        (tab) =>
          tab.denominator === r.denominator && tab.values.includes(r.index),
      );
      if (matching.length !== 1) continue;
      const tab = matching[0];
      const target = vars.filter((v) => v.name === m.variable);
      if (target.length !== 1 || target[0].literal !== m.mean) continue;
      witnesses.push({
        固定输入: { [tab.index]: r.index },
        变化输入: { [m.variable]: m.submeans },
        输出: tab.output,
        取值: r.conditional,
        比较: [r.denominator, r.reference],
        差额: r.margins,
      });
    }
    if (witnesses.length)
      bindings.push({
        计算: m.id,
        变量版本: vars
          .slice(0, 16)
          .map((v) => [v.name, v.uid, v.expr, v.def?.meaning, v.def?.unit]),
        固定常量: fixed,
        反转见证: witnesses.slice(0, 6),
        约束: "仅保持等人数混合均值，未认证现实分布",
        关联: m.affected.map((x) => x[0]),
      });
  }
  return bindings;
}
export function support(t) {
  const claims = latest(t.claims),
    sources = latest(t.sources),
    worlds = worldView(t);
  const map = new Map(claims.map((c) => [c.id, c]));
  const rows = claims.map((c) => {
    const paths = [],
      seen = new Set(),
      todo = [[c.id]];
    while (todo.length) {
      const path = todo.shift(),
        id = path.at(-1);
      if (seen.has(id)) continue;
      seen.add(id);
      const x = map.get(id);
      if (!x || x.state === "撤回") {
        paths.push({ path, type: x ? "撤回" : "缺少判断" });
        continue;
      }
      for (const w of worlds) {
        if (w.error) continue;
        const rules = w.tests?.filter((r) => r.claim === id);
        if (rules?.length) {
          for (const rule of rules)
            if (rule.version === x.version && rule.witness)
              paths.push({
                path,
                type: "域内充分条件被反例否定",
                experiment: w.id,
                version: w.version,
                rule,
              });
          continue;
        }
        if (!w.conflict) continue;
        if (
          !(x.calculations || []).includes(w.id) &&
          !w.spec?.claims?.includes(id) &&
          !w.spec?.calculations?.some((k) => x.calculations?.includes(k))
        )
          continue;
        paths.push({
          path,
          type: w.variable ? "均值情景排序变化" : "声明域无共同最优",
          experiment: w.id,
          variable: w.variable,
          version: w.version,
        });
      }
      for (const src of x.support || [])
        if (!sources.some((s) => s.id === src && s.verified))
          paths.push({ path, type: "引文未匹配", source: src });
      for (const dep of x.depends || [])
        if (!seen.has(dep)) todo.push([...path, dep]);
    }
    const active = c.state !== "撤回";
    const status = !active
      ? "已撤回"
      : paths.some((p) => p.rule)
        ? "依赖链中存在域内反例"
        : paths.some((p) => p.experiment)
          ? "关联计算存在相反排序"
          : paths.length
            ? "依据有缺口"
            : "未发现支持变化";
    return {
      id: c.id,
      version: c.version,
      status,
      paths,
      text: c.text,
      support: c.support,
      against: c.against,
      depends: c.depends,
      assumptions: c.assumptions,
      calculations: c.calculations,
    };
  });
  return rows;
}
export async function updateRevision(work, t, peers = []) {
  const reg = features.semantics ? await registry(work, t) : undefined;
  const bindings = reg ? semantics(t, reg) : [];
  const rules = reg
    ? (t.worlds || []).flatMap((w) =>
        (w.tests || []).map((test) => ({
          ...test,
          model: w.id,
          current: latest(t.claims).some(
            (c) => c.id === test.claim && c.version === test.version,
          ),
        })),
      )
    : [];
  const beliefs = features.beliefs ? support(t) : [];
  const decisions = reg
    ? decisionState(t, reg, bindings, rules, peers)
    : undefined;
  const state = { reg, bindings, beliefs, rules, decisions };
  const id = hash(state);
  if (t.revision?.id === id) return false;
  const old = t.revision;
  const changes = beliefs
    .filter(
      (c) => hash(c) !== hash(old?.beliefs.find((x) => x.id === c.id) || null),
    )
    .map((c) => ({
      id: c.id,
      before: old?.beliefs.find((x) => x.id === c.id)?.status,
      after: c.status,
      version: c.version,
    }));
  const previous = old?.reg?.vars || [];
  const changedVariables = previous.filter(
    (v) => !reg?.vars.some((x) => x.uid === v.uid),
  );
  t.revision = { ...state, id, changes };
  (t.revisionLog ??= []).push({
    id,
    time: Date.now(),
    changes,
    changedVariables,
    decisionChanges: decisions?.basis.filter(
      (b) =>
        !old?.decisions?.basis.some(
          (x) => x.claim === b.claim && hash(x) === hash(b),
        ),
    ),
    branchVersions: decisions?.branches.map((b) => [
      b.id,
      b.leaf,
      b.version,
      hash(b),
    ]),
  });
  t.revisionLog = t.revisionLog.slice(-64);
  return true;
}
export function viewRevision(t) {
  const r = t.revision;
  if (!r) return {};
  const changes = r.beliefs
    .filter((c) => c.status !== "未发现支持变化" && c.status !== "已撤回")
    .sort(
      (a, b) =>
        Number(b.paths.some((p) => p.experiment)) -
        Number(a.paths.some((p) => p.experiment)),
    );
  const refs = new Set(
    changes.flatMap((c) => [...(c.support || []), ...(c.against || [])]),
  );
  const files = Object.fromEntries(
    (t.library || []).map((s) => [s.url, s.path]),
  );
  return {
    focus: features.projection
      ? {
          files,
          refs: latest(t.sources)
            .filter((s) => refs.has(s.id))
            .flatMap((s) => [files[s.url], s.quote])
            .filter(Boolean),
        }
      : undefined,
    data: {
      ...observations(r.decisions),
      ...(features.beliefs && changes.length
        ? {
            支持变动: changes.slice(0, 8).map((c) => ({
              判断: c.id,
              当前文本: c.text.slice(0, 180),
              版本: c.version,
              依据状态: c.status,
              路径: c.paths.slice(0, 4),
              仍有引文: c.support?.filter((k) =>
                latest(t.sources).some((s) => s.id === k && s.verified),
              ),
            })),
          }
        : {}),
      ...(r.rules?.length
        ? { 命题检验: r.rules.filter((x) => x.current).slice(0, 6) }
        : {}),
      ...(r.bindings.length ? { 语义绑定: r.bindings.slice(-3) } : {}),
      ...(r.reg?.errors.length ? { 定义异常: r.reg.errors.slice(0, 6) } : {}),
      ...(r.reg?.vars.some((v) => v.def)
        ? { 显式变量: r.reg.vars.filter((v) => v.def).slice(-12) }
        : {}),
    },
  };
}
