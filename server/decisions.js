import { latest } from "./domain.js";
import { digest } from "./workspace.js";
import { solve } from "./worlds.js";

const hash = (x) => digest(JSON.stringify(x));
const ordered = (x) => Object.entries(x).sort(([a], [b]) => a.localeCompare(b));
const unique = (a) => [...new Set(a)];
const fields = [
  "unit",
  "subject",
  "statistic",
  "baseline",
  "horizon",
  "condition",
];
// Only the AST subset produced by lineage.py. Never interpret Python text.
export function calculate(model, inputs = {}) {
  const values = new Map(Object.entries(inputs));
  const used = new Set();
  let budget = 512;
  function val(e) {
    if (--budget < 0) throw Error("表达式超限");
    if (Number.isFinite(e)) return e;
    if (typeof e === "string") {
      if (values.has(e)) return values.get(e);
      if (used.has(e) || !Object.hasOwn(model.terms, e))
        throw Error("无法解析 " + e);
      used.add(e);
      const x = val(model.terms[e]);
      values.set(e, x);
      return x;
    }
    if (!Array.isArray(e)) throw Error("不支持的符号");
    let [op, a, b] = e;
    a = val(a);
    b = val(b);
    const result = { Add: a + b, Sub: a - b, Mult: a * b, Div: a / b }[op];
    if (!Number.isFinite(result)) throw Error("非有限结果");
    return result;
  }
  for (const [k, v] of values)
    if (!model.inputs.includes(k) || !Number.isFinite(v))
      throw Error("输入不符");
  const output = val(model.output),
    reference = val(model.reference);
  if (!Number.isFinite(output) || !Number.isFinite(reference))
    throw Error("缺少输入");
  return { output, reference, margin: output - reference };
}

function compile(t, b) {
  const calc = b.计算,
    src = t.lineage[calc],
    rows = b.反转见证,
    w = rows[0];
  const fixed = Object.keys(w.固定输入)[0],
    vary = Object.keys(w.变化输入)[0];
  const terms = Object.create(null);
  for (const v of src.bindings)
    terms[v.name] = Object.hasOwn(terms, v.name) ? null : v.formula;
  const model = {
    calc,
    terms,
    output: w.输出,
    reference: w.比较[0],
    inputs: [fixed, vary],
  };
  const tab = src.tables.find(
    (x) =>
      x.index === fixed && x.output === w.输出 && x.denominator === w.比较[0],
  );
  if (!tab) return;
  const range = unique([...w.变化输入[vary], terms[vary]]).sort(
    (a, b) => a - b,
  );
  if (!range.every(Number.isFinite)) return;
  const table = tab.values.map((index) => {
    const scores = range.map((m) =>
      calculate(model, { [fixed]: index, [vary]: m }),
    );
    const a = scores[0],
      z = scores.at(-1);
    const flip = a.margin * z.margin < 0;
    return {
      index,
      outputs: scores.map((s) => s.output),
      flip,
      ...(flip ? { mix: -a.margin / (z.margin - a.margin) } : {}),
    };
  });
  // Replay must agree before attributing an output column to a symbolic equation.
  for (const r of rows) {
    const row = table.find((x) => x.index === r.固定输入[fixed]);
    if (
      !row?.flip ||
      r.比较[0] !== model.reference ||
      r.变化输入[vary]?.some(
        (v, i) => Math.abs(row.outputs[range.indexOf(v)] - r.取值[i]) > 0.501,
      ) ||
      r.比较[1] !== terms[model.reference]
    )
      return;
  }
  const source = t.calculations.find((c) => c.id === calc);
  const dependencies = unique(
    src.bindings
      .flatMap((x) => x.inputs)
      .filter((k) => Object.hasOwn(terms, k)),
  );
  return {
    ...model,
    version: hash([src.hash, b.变量版本]),
    range,
    table,
    dependencies,
    source: source?.id,
  };
}

export function compareVariables(reg, ids) {
  const vars = ids.map((k) =>
    reg.vars.filter((v) => v.id === k || v.uid === k),
  );
  if (vars.some((a) => a.length !== 1))
    return { ids, missing: ["变量未定义或有多次赋值"], conflicts: [] };
  const defs = vars.map(([v]) => v.def);
  const conflicts = [],
    missing = [];
  for (const field of fields) {
    const a = defs.map((d) => d?.[field]);
    if (unique(a.filter(Boolean)).length > 1)
      conflicts.push({ field, values: a });
    if (a.includes(undefined)) missing.push(field);
  }
  return { ids, versions: vars.map((a) => a[0].uid), missing, conflicts };
}
function compareRegistry(t, reg) {
  const grouped = new Map(),
    checks = [];
  for (const v of reg.vars)
    if (v.def?.identity) {
      if (!grouped.has(v.def.identity)) grouped.set(v.def.identity, []);
      grouped.get(v.def.identity).push(v.uid);
    }
  for (const [identity, keys] of grouped)
    if (keys.length > 1)
      checks.push({ identity, ...compareVariables(reg, keys) });
  for (const [calc, s] of Object.entries(t.lineage || {}))
    for (const g of s.series || []) {
      const ids = g.names.map((k) => calc + "." + k),
        widths = ids.map((id) => {
          const vars = reg.vars.filter((v) => v.id === id);
          return vars.length === 1 ? vars[0].length : null;
        });
      if (unique(widths.filter(Number.isFinite)).length > 1)
        checks.push({
          ids,
          calc,
          operation: g.function,
          conflicts: [{ field: "输入项数", values: widths }],
          missing: ["是否同一时间尺度"],
        });
    }
  return checks;
}

// Same action labels and declared scope. A document id alone is not an observation identity.
export function competition(t, peers = []) {
  const groups = new Map(),
    pairs = [],
    models = [];
  let remaining = 32768;
  for (const p of [t, ...peers])
    for (const m of p.worlds || []) {
      if (!m.spec || m.error || m.count > remaining) continue;
      const s = m.spec,
        actions = Object.keys(s.actions).sort();
      const refs = s.constraints.map((c) => {
        const src = latest(p.sources || []).find(
          (x) => x.id === c.ref && x.verified,
        );
        return src
          ? hash([src.archiveHash || src.url, src.quote])
          : [p.id, c.ref];
      });
      const id = [p.id, m.id, m.version];
      models.push({
        id,
        leaf: p.originLeaf,
        title: m.title,
        assumptions: s.assumptions,
        common: m.common,
        prior: m.prior?.winners,
      });
      const key = hash([
        s.scope ? ["scope", s.scope] : ["lineage", p.originLeaf ? t.id : p.id],
        actions,
        Object.keys(s.domains).sort(),
        s.constraints.map(({ ref, ...c }, i) => [refs[i], c]),
      ]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ id, m });
      remaining -= m.count;
    }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const rows = group.map(({ m }) => {
      const byInput = new Map();
      solve(m.spec, (rs) =>
        rs.forEach((r) => byInput.set(JSON.stringify(ordered(r.x)), r)),
      );
      return byInput;
    });
    for (let i = 0; i < group.length; i++)
      for (let j = 0; j < i; j++) {
        if (pairs.length >= 48) return { models, pairs, truncated: true };
        let shared = 0,
          opposed = 0,
          point;
        for (const [key, a] of rows[i]) {
          const b = rows[j].get(key);
          if (!b) continue;
          shared++;
          if (!a.winners.some((k) => b.winners.includes(k))) {
            opposed++;
            point ??= {
              input: a.x,
              outputs: [a.payoffs, b.payoffs],
              winners: [a.winners, b.winners],
            };
          }
        }
        pairs.push({ ids: [group[i].id, group[j].id], shared, opposed, point });
      }
  }
  return { models, pairs: pairs.sort((a, b) => b.opposed - a.opposed) };
}

// A threshold extracted from prose is a hypothesis, not a formal statement.
// Bind only to a named input in a linked calculation. No topic vocabulary.
function candidate(c, m) {
  const [key, hidden] = m.inputs;
  if (!(c.calculations || []).includes(m.calc)) return;
  const match = new RegExp(
    "(?:^|[^a-z0-9_])" +
      key +
      "\\s*(>=|>|≥|高于|超过)\\s*(?:约)?\\s*(\\d+(?:\\.\\d+)?)\\s*(%?)",
    "i",
  ).exec(c.text);
  if (!match) return;
  const n = Number(match[2]) / (match[3] ? 100 : 1);
  const row = m.table.find(
    (r) =>
      r.flip && ([">=", "≥"].includes(match[1]) ? r.index >= n : r.index > n),
  );
  if (!row) return;
  return {
    claim: c.id,
    version: c.version,
    calculation: m.calc,
    condition: match[0].trim().replace(/^[^a-z0-9_]/i, ""),
    fixed: { [key]: row.index },
    unresolved: hidden,
    outputs: row.outputs,
    reference: m.terms[m.reference],
    domain: m.range,
  };
}

export function decisionState(t, reg, bindings, rules, peers = []) {
  const programs = [],
    candidates = [],
    checks = compareRegistry(t, reg);
  for (const b of bindings) {
    try {
      const m = compile(t, b);
      if (m) programs.push(m);
    } catch {
      /* an unsupported equation has no authoritative decision */
    }
  }
  const claims = latest(t.claims),
    rejected = new Map(),
    paths = new Map(),
    routes = new Map();
  const ids = new Set(claims.map((c) => c.id));
  for (const c of claims) {
    const conflicts = (c.comparisons || []).map((a) =>
      compareVariables(reg, a),
    );
    checks.push(...conflicts.map((x) => ({ ...x, claim: c.id })));
    const reasons = [];
    const old = t.revision?.decisions?.basis.find(
      (x) => x.claim === c.id && x.version === c.version,
    );

    if (
      old?.pins &&
      hash(old.pins) !== hash(conflicts.map((x) => x.versions || []))
    )
      reasons.push("口径绑定版本已变化");
    if (t.stale?.includes(c.id)) reasons.push("原依据已变化");
    if (c.state === "撤回") reasons.push("已撤回");
    for (const rule of rules)
      if (rule.claim === c.id && rule.current && rule.witness)
        reasons.push(rule.model + " 域内反例");
    if (
      conflicts.some(
        (x) =>
          x.conflicts.length || x.missing.includes("变量未定义或有多次赋值"),
      )
    )
      reasons.push("比较口径冲突或变量无法定位");
    if (reasons.length) {
      rejected.set(c.id, reasons);
      paths.set(c.id, [c.id]);
    }
    const options =
      c.depends?.length || !c.supportRoutes?.length
        ? [c.depends || [], ...(c.supportRoutes || [])]
        : c.supportRoutes;
    routes.set(c.id, options);
    for (const p of programs) {
      const hit = candidate(c, p);
      if (hit) candidates.push(hit);
    }
  }
  // Least fixed point: a cycle alone cannot rescue a broken derivation.
  const alive = new Map();
  for (let n = -1; n !== alive.size;) {
    n = alive.size;
    for (const c of claims) {
      if (rejected.has(c.id) || alive.has(c.id)) continue;
      const route = routes.get(c.id).find((a) => a.every((k) => alive.has(k)));
      if (route) alive.set(c.id, route);
    }
  }
  for (let n = -1; n !== paths.size;) {
    n = paths.size;
    for (const c of claims) {
      if (alive.has(c.id) || paths.has(c.id)) continue;
      const deps = routes.get(c.id).flat(),
        bad = deps.find((k) => paths.has(k) || !ids.has(k));
      if (bad) paths.set(c.id, [c.id, ...(paths.get(bad) || [bad])]);
    }
  }
  const basis = claims.map((c) => {
    const route = alive.get(c.id),
      reason =
        rejected.get(c.id) ||
        (!route ? [paths.has(c.id) ? "无有效前提路径" : "循环无独立依据"] : []);
    return {
      claim: c.id,
      version: c.version,
      pins:
        t.revision?.decisions?.basis.find(
          (x) => x.claim === c.id && x.version === c.version,
        )?.pins ||
        checks.filter((x) => x.claim === c.id).map((x) => x.versions || []),
      eligible: !!route,
      route,
      reason,
      path: paths.get(c.id),
      conditional: candidates.some((x) => x.claim === c.id),
    };
  });
  const rivals = competition(t, peers);
  const branches = [t, ...peers]
    .filter((p) => p.answer || p.report || p.predictions?.length)
    .map((p) => ({
      id: p.id,
      leaf: p.originLeaf,
      version: p.history?.length,
      position: (p.answer || p.report || "").slice(0, 440),
      inputs: (p.library || []).map((s) => s.hash),
      predictions: latest(p.predictions || [])
        .slice(-8)
        .map((q) => [q.id, q.text, q.claim]),
      assumptions: latest(p.claims || [])
        .filter((c) => c.kind === "假设" && c.state !== "撤回")
        .map((c) => [c.id, c.text.slice(0, 180)])
        .slice(-8),
    }));
  // One empirical mean permits multiple conditional predictions on the same inputs.
  const alternatives = programs.map((m) => ({
    calculation: m.calc,
    coordinate: m.inputs[0],
    varying: m.inputs[1],
    aggregate: m.terms[m.inputs[1]],
    conditional: [m.range[0], m.range.at(-1)],
    competing: m.table
      .filter((r) => r.flip)
      .map((r) => ({
        input: r.index,
        pooled: r.outputs[1],
        subgroups: [r.outputs[0], r.outputs.at(-1)],
        threshold: r.mix,
      })),
    evidence: m.version,
  }));
  return {
    programs,
    candidates,
    checks,
    basis,
    rivals,
    branches,
    alternatives,
  };
}

export function observations(d) {
  if (!d) return {};
  const invalid = d.basis.filter((c) => !c.eligible);
  const diff = d.checks.filter((c) => c.conflicts.length || c.claim);
  return {
    ...(d.alternatives?.length
      ? {
          同一总体均值下的条件预测: d.alternatives
            .slice(0, 4)
            .map((x) => ({ ...x, competing: x.competing.slice(0, 6) })),
        }
      : {}),
    ...(d.programs.length
      ? {
          可执行比较: d.programs.slice(-4).map((m) => ({
            计算: m.calc,
            输入: m.inputs,
            式: m.terms,
            输出: m.output,
            基准: m.reference,
            变化取值: m.range,
            同一输入的反转: m.table
              .filter((x) => x.flip)
              .slice(0, 8)
              .map((r) => ({
                固定值: r.index,
                结果: r.outputs,
                两端混合打平时末端权重: r.mix,
              })),
            范围: "计算情景，混合权重未观测",
          })),
        }
      : {}),
    ...(invalid.length ? { 失效路径: invalid.slice(0, 16) } : {}),
    ...(d.candidates.length
      ? { 条件不足的候选规则: d.candidates.slice(0, 8) }
      : {}),
    ...(diff.length ? { 跨计算口径: diff.slice(0, 10) } : {}),
    ...(d.rivals.pairs.length ? { 模型分歧: d.rivals.pairs.slice(0, 8) } : {}),
    ...(d.branches.length > 1
      ? { 会话模型: d.branches.slice(0, 6).map(({ inputs, ...b }) => b) }
      : {}),
  };
}
export function blockedBasis(t) {
  const current = new Map(latest(t.claims || []).map((c) => [c.id, c]));
  return new Map(
    (t.revision?.decisions?.basis || [])
      .filter((b) => !b.eligible && current.get(b.claim)?.version === b.version)
      .map((b) => [b.claim, b]),
  );
}
export function reportConflicts(t) {
  const blocked = blockedBasis(t),
    defects = [];
  for (const [id, b] of blocked) {
    const c = latest(t.claims).find((x) => x.id === id);
    if (c.state === "撤回") continue;
    if (t.report.includes("](#" + id + ")") || t.report.includes(c.text))
      defects.push(
        "失效依据 " +
          id +
          " · " +
          b.reason.join("、") +
          " " +
          (b.path || []).join(" ← "),
      );
  }
  return defects;
}
