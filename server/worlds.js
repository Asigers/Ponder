import fs from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { digest, files, scores } from "./workspace.js";
import { latest } from "./domain.js";

// Linear observations over finite domains. No evaluation of model-supplied code.
const key = z
  .string()
  .min(1)
  .max(64)
  .refine((s) => !Object.hasOwn(Object.prototype, s));
const num = z.number().finite().min(-1e30).max(1e30);
const expr = z.strictObject({
  terms: z.record(key, num),
  offset: num.default(0),
  products: z
    .array(z.tuple([key, key, num]))
    .max(24)
    .optional(),
});
const constraint = expr.extend({
  op: z.enum(["=", "<=", ">="]),
  value: num,
  ref: z.string().min(1).max(160),
});
const spec = z.strictObject({
  title: z.string().min(1).max(160),
  domains: z.record(key, z.array(num).min(1).max(500)),
  constraints: z.array(constraint).max(40),
  actions: z.record(key, expr),
  scope: key.optional(),
  assumptions: z.array(z.string().max(240)).max(20).default([]),
  probabilities: z.array(num.nonnegative()).max(8192).optional(),
  claims: z.array(key).max(32).default([]),
  rules: z
    .array(
      z.strictObject({
        claim: key,
        version: z.number().int().positive(),
        when: z.array(constraint).max(12),
        winner: key,
      }),
    )
    .max(12)
    .optional(),
  calculations: z.array(key).max(32).default([]),
});
export const format = {
  文件: "hypotheses/*.world.json",
  格式: {
    title: "名称",
    domains: { 变量: [0, 1] },
    constraints: [{ terms: { 变量: 1 }, op: "<=", value: 1, ref: "约束依据" }],
    actions: { 甲: { terms: { 变量: 1 } }, 乙: { terms: {}, offset: 0.5 } },
  },
  可选: "assumptions、claims、calculations 字符串数组；probabilities 按可行组合顺序指定联合先验。最多8192种组合，收益越高越好",
};
const symbols = (e) => [
  ...Object.keys(e.terms),
  ...(e.products || []).flatMap(([a, b]) => [a, b]),
];
const value = (e, x) =>
  Object.entries(e.terms).reduce((a, [k, w]) => a + w * x[k], e.offset) +
  (e.products || []).reduce((v, [a, b, w]) => v + w * x[a] * x[b], 0);
const near = (a, b) =>
  Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b));
const pass = (v, c) =>
  near(v, c.value) ||
  (c.op === "<=" && v < c.value) ||
  (c.op === ">=" && v > c.value);
const best = (a) => Math.max(...Object.values(a));
const winners = (a) => Object.keys(a).filter((k) => near(a[k], best(a)));
function decision(rows, keys, probs) {
  const names = Object.keys(rows[0].payoffs);
  const common = names.filter((k) => rows.every((r) => r.winners.includes(k)));
  const regret = Object.fromEntries(
    names.map((k) => [
      k,
      Math.max(...rows.map((r) => best(r.payoffs) - r.payoffs[k])),
    ]),
  );
  const worst = names.map((k) =>
    rows.reduce((a, b) =>
      best(a.payoffs) - a.payoffs[k] >= best(b.payoffs) - b.payoffs[k] ? a : b,
    ),
  );
  const witnesses = [...new Set([rows[0], ...worst])];
  const result = {
    common,
    regret,
    witnesses,
    unresolved: keys.filter((k) => rows.some((r) => r.x[k] !== rows[0].x[k])),
  };
  if (probs !== undefined) {
    if (
      probs.length !== rows.length ||
      probs.some((p) => p < 0 || !Number.isFinite(p)) ||
      !near(
        probs.reduce((s, p) => s + p, 0),
        1,
      )
    )
      throw Error("先验必须覆盖全部可行组合且总和为 1");
    const payoff = (indices) =>
      Object.fromEntries(
        names.map((k) => [
          k,
          indices.reduce((s, i) => s + probs[i] * rows[i].payoffs[k], 0),
        ]),
      );
    const expected = payoff(rows.map((_, i) => i));
    const base = best(expected);
    const info = Object.fromEntries(
      keys
        .map((k) => {
          const groups = new Map();
          rows.forEach((r, i) => {
            const v = r.x[k];
            if (!groups.has(v)) groups.set(v, []);
            groups.get(v).push(i);
          });
          return [
            k,
            Math.max(
              0,
              [...groups.values()].reduce((s, g) => s + best(payoff(g)), 0) -
                base,
            ),
          ];
        })
        .sort((a, b) => b[1] - a[1]),
    );
    result.prior = {
      expected,
      winners: winners(expected),
      evpi: Math.max(
        0,
        rows.reduce((s, r, i) => s + probs[i] * best(r.payoffs), 0) - base,
      ),
      info,
    };
  }
  return result;
}
export function solve(raw, visit) {
  const s = spec.parse(raw),
    keys = Object.keys(s.domains),
    actions = Object.entries(s.actions);
  if (
    !keys.length ||
    keys.length > 16 ||
    actions.length < 2 ||
    actions.length > 12
  )
    throw Error("需要 1–16 个变量与 2–12 个行动");
  let count = 1;
  for (const vs of Object.values(s.domains)) {
    if (new Set(vs).size !== vs.length) throw Error("变量取值重复");
    count *= vs.length;
  }
  if (count > 8192) throw Error("组合超过 8192");
  for (const e of [...s.constraints, ...Object.values(s.actions)])
    for (const k of symbols(e))
      if (!Object.hasOwn(s.domains, k)) throw Error("未知变量 " + k);
  const rows = [];
  for (let i = 0; i < count; i++) {
    let n = i;
    const x = {};
    for (const k of keys.toReversed()) {
      const vs = s.domains[k];
      x[k] = vs[n % vs.length];
      n = Math.floor(n / vs.length);
    }
    const checks = s.constraints.map((c) => value(c, x));
    if (!s.constraints.every((c, j) => pass(checks[j], c))) continue;
    const payoffs = Object.fromEntries(
      actions.map(([k, e]) => [k, value(e, x)]),
    );
    rows.push({ x, checks, payoffs, winners: winners(payoffs) });
  }
  if (!rows.length) throw Error("声明的有限域内无可行组合");
  if (typeof visit === "function") visit(rows);
  const tests = s.rules?.map((rule) => {
    if (
      !Object.hasOwn(s.actions, rule.winner) ||
      rule.when.some((c) =>
        symbols(c).some((k) => !Object.hasOwn(s.domains, k)),
      )
    )
      throw Error("命题引用未知选项或变量");
    const applicable = rows.filter((r) =>
      rule.when.every((c) => pass(value(c, r.x), c)),
    );
    const witness = applicable.find((r) => !r.winners.includes(rule.winner));
    return {
      ...rule,
      applicable: applicable.length,
      witness,
      status: witness
        ? "域内反例"
        : applicable.length
          ? "域内成立"
          : "前件无解",
    };
  });
  return {
    tests,
    title: s.title,
    spec: s,
    count,
    feasible: rows.length,
    ...decision(rows, keys, s.probabilities),
  };
}

// A mean-preserving split is a witness only for that moment, never for all
// real-world facts. A numeric column is a ratio only if the code and outputs agree.
export function splitEvidence(c, v, low, high, constants) {
  const table = (s) =>
    s
      .trim()
      .split("\n")
      .map((l) => l.trim().split(/\s+/).map(Number));
  const [a, b] = [table(low), table(high)],
    mid = table(c.output);
  const rows = [];
  const candidates = constants.filter(
    (d) =>
      d.name !== v.name &&
      d.value > 0 &&
      new RegExp("/\\s*" + d.name + "\\b").test(c.command),
  );
  for (const d of candidates) {
    for (let i = 0; i < mid.length && rows.length < 12; i++) {
      const parts = [a[i], mid[i], b[i]];
      if (
        !parts.every(
          (r) =>
            r?.length === mid[i].length &&
            r.length >= 3 &&
            r.every(Number.isFinite) &&
            r[0] === mid[i][0],
        )
      )
        continue;
      if (
        !parts.every((r) => Math.abs(r.at(-2) / d.value - r.at(-1)) <= 0.005001)
      )
        continue;
      const l = a[i].at(-2),
        h = b[i].at(-2);
      if (!(Math.min(l, h) < d.value && Math.max(l, h) > d.value)) continue;
      rows.push({
        line: i + 1,
        index: mid[i][0],
        denominator: d.name,
        reference: d.value,
        conditional: [l, h],
        margins: [l - d.value, h - d.value],
        robust: [],
        maxRegret: {
          output: Math.max(d.value - l, d.value - h),
          reference: Math.max(l - d.value, h - d.value),
        },
        base: mid[i].at(-2),
        switchWeight: (d.value - l) / (h - l),
      });
    }
  }
  const left = scores(low),
    right = scores(high);
  let rank;
  if (
    left &&
    right &&
    Object.keys(left).length <= 12 &&
    Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every((k) => Object.hasOwn(right, k))
  ) {
    rank = decision(
      [left, right].map((payoffs, i) => ({
        x: { group: i },
        payoffs,
        winners: winners(payoffs),
      })),
      ["group"],
    );
  }
  return {
    variable: v.name,
    weights: { population: [0.5, 0.5], target: null },
    mean: v.value,
    submeans: [v.value * 0.5, v.value * 1.5],
    rows,
    rank,
    samples: [low, high].map((s) => s.slice(0, 1600)),
  };
}

export async function splitRuns(c, vars, execute) {
  const results = [];
  for (const v of vars
    .filter(
      (v) =>
        /(^|_)(avg|mean|average)(_|$)/i.test(v.name) &&
        v.value > 0 &&
        Number.isFinite(1.5 * v.value),
    )
    .slice(0, 2)) {
    const low = await execute({ [v.name]: v.value * 0.5 });
    const high = await execute({ [v.name]: v.value * 1.5 });
    results.push(splitEvidence(c, v, low, high, vars));
  }
  return results;
}
export function affected(t, calculations, claims = []) {
  const set = new Set(claims),
    all = latest(t.claims || []);
  let change = true;
  while (change) {
    change = false;
    for (const item of all)
      if (
        !set.has(item.id) &&
        (item.calculations?.some((k) => calculations.includes(k)) ||
          item.depends?.some((k) => set.has(k)))
      ) {
        set.add(item.id);
        change = true;
      }
  }
  return all
    .filter((c) => set.has(c.id))
    .map((c) => [c.id, c.version, c.state]);
}

export function refreshWorlds(work, t) {
  const models = (t.worlds ??= []),
    byId = new Map(models.map((m) => [m.id, m]));
  const next = [];
  for (const f of files(work)
    .filter((f) => /^hypotheses\/.*\.world\.json$/.test(f.name))
    .slice(0, 12)) {
    const raw =
      f.size > 65536 ? "" : fs.readFileSync(join(work, f.name), "utf8");
    const hash = digest(raw),
      old = byId.get(f.name);
    if (old?.hash === hash) {
      next.push(old);
      continue;
    }
    const m = {
      id: f.name,
      hash,
      time: Date.now(),
      version:
        1 +
        (old?.version ||
          t.worldHistory?.findLast((m) => m.id === f.name)?.version ||
          0),
    };
    try {
      if (!raw) throw Error("空模型或文件超过64 KiB");
      Object.assign(m, solve(JSON.parse(raw)));
    } catch (e) {
      m.error = e.message.slice(0, 260);
    }
    next.push(m);
  }
  if (next.length === models.length && next.every((m, i) => models[i] === m))
    return false;
  t.worldHistory = [
    ...(t.worldHistory || []),
    ...models.filter((m) => !next.includes(m)),
  ].slice(-32);
  t.worlds = next;
  return true;
}

export function worldView(t) {
  const list = [];
  for (const s of t.stress || [])
    for (const m of s.splits || []) {
      list.push({
        id: s.id,
        origin: "系统均值分解",
        scope:
          "假设情景，仅约束总体均值。末两列按输出值和比值解析，业务含义未核实",
        affected: affected(t, [s.id]),
        ...m,
        conflict: !!m.rows.length || !!(m.rank && !m.rank.common.length),
      });
    }
  for (const m of t.worlds || []) {
    list.push({
      ...m,
      sources: m.spec?.constraints.map((c) => [
        c.ref,
        latest(t.sources || []).some((x) => x.id === c.ref && x.verified),
      ]),
      origin: "工作区模型",
      scope: "仅限声明的有限域及约束，来源匹配不证明约束成立",
      conflict: !!m.common && !m.common.length,
      affected: affected(t, m.spec?.calculations || [], m.spec?.claims || []),
    });
  }
  return list.sort(
    (a, b) =>
      Number(b.conflict) - Number(a.conflict) ||
      (b.prior?.evpi || 0) - (a.prior?.evpi || 0),
  );
}
export function decisionContext(t, peers) {
  const list = [t, ...peers.filter(Boolean)]
    .flatMap((p) => worldView(p).map((m) => ({ ...m, session: p.id })))
    .sort((a, b) => Number(b.conflict) - Number(a.conflict));
  return list.slice(0, 4).map((m) =>
    m.variable
      ? {
          来源: [m.session, m.id, m.variable],
          类型: m.origin,
          限定: m.scope,
          对应判断: latest(
            [t, ...peers].find((p) => p?.id === m.session)?.claims || [],
          )
            .filter(
              (c) =>
                m.affected.some(([id]) => id === c.id) && c.state !== "撤回",
            )
            .slice(-4)
            .map((c) => [c.id, c.text.slice(0, 220)]),
          已约束的总体权重: m.weights?.population,
          目标对象权重: m.weights?.target,
          总体均值: m.mean,
          等人数子群均值: m.submeans,
          同一行相反排序: m.rows.slice(0, 4).map((r) => ({
            行: r.line,
            首列: r.index,
            比较基准: [r.denominator, r.reference],
            基准差额: r.base - r.reference,
            两组输出: r.conditional,
            两组差额: r.margins,
            两组共同优胜项: r.robust,
            最大机会损失: r.maxRegret,
            第二组权重打平点: r.switchWeight,
          })),
          数值降序: m.rank,
          ...(!m.rows.length && !m.rank
            ? { 两组输出片段: m.samples.map((s) => s.slice(0, 240)) }
            : {}),
        }
      : {
          来源: [m.session, m.id, m.version],
          限定: m.scope,
          对应判断: m.affected,
          异常: m.error,
          名称: m.title,
          约束来源及引文匹配: m.sources,
          可行数: m.feasible,
          组合数: m.count,
          共同最优: m.common,
          各行动最大损失差: m.regret,
          相容样本: m.witnesses?.slice(0, 4),
          假设: m.spec?.assumptions,
          给定先验: m.prior,
        },
  );
}

// Compare decision rules only on literally identical observation sets and action labels
// within one workspace. A matching citation ID in another session may differ.
export function compareWorlds(t) {
  const groups = new Map();
  for (const m of t.worlds || []) {
    if (m.error || !m.spec?.constraints.length) continue;
    const { domains, constraints, actions } = m.spec;
    const key = digest(
      JSON.stringify([domains, constraints, Object.keys(actions).sort()]),
    );
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const pairs = [];
  for (const [hash, models] of groups) {
    for (const [i, a] of models.entries())
      for (const b of models.slice(i + 1)) {
        const common = a.common.filter((k) => b.common.includes(k));
        const flip = !!(a.common.length && b.common.length && !common.length);
        const differentPrior =
          JSON.stringify(a.spec.probabilities) !==
          JSON.stringify(b.spec.probabilities);
        pairs.push({
          hash,
          models: [a.id, b.id],
          versions: [a.version, b.version],
          common,
          flip,
          differentPrior,
          winners: [a.common, b.common],
          assumptions: [a.spec.assumptions, b.spec.assumptions],
        });
      }
  }
  return pairs.sort((a, b) => Number(b.flip) - Number(a.flip));
}
