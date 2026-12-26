import { feedback, latest } from "./domain.js";
import { status } from "./findings.js";
import { digest, scores } from "./workspace.js";

// Observations have no authority to accept/reject a hypothesis or start a turn.
const clean = (s) =>
  String(s || "")
    .replace(/\s+/g, " ")
    .trim();
const clip = (s, n = 128) => clean(s).slice(0, n);
const unique = (xs) => [...new Set(xs)];
const items = (x) => (Array.isArray(x) ? x : []);
const decimals = (x) => Number(x.toPrecision(9));

export function profile(text) {
  // Only exact rectangular, unquoted, finite numeric data. No inferred units.
  const out = [];
  const lines = text.slice(0, 500000).split(/\r?\n/);
  if (text.length > 500000) lines.pop();
  for (let i = 0; i < lines.length && out.length < 8; i++) {
    const h = lines[i],
      sep = h.includes("\t") ? "\t" : ",";
    if (!h.includes(sep) || h.includes('"')) continue;
    const names = h.split(sep).map((x) => x.trim());
    if (
      names.length < 3 ||
      names.length > 24 ||
      names.some((x) => !x || x.length > 60) ||
      unique(names).length !== names.length
    )
      continue;
    let rows = [];
    while (
      i + 1 < lines.length &&
      lines[i + 1].split(sep).length === names.length
    )
      rows.push(lines[++i].split(sep).map((x) => x.trim()));
    if (
      rows.length < 2 ||
      rows.some((row) => row.some((x) => !x || x.includes('"')))
    )
      continue;
    const cols = names
      .map((key, k) => ({ key, x: rows.map((r) => Number(r[k])) }))
      .filter((c) => c.x.every(Number.isFinite));
    const dup = rows.length - unique(rows.map((r) => JSON.stringify(r))).length;
    if (dup) out.push({ type: "相同数据行", columns: names, count: dup });
    const sum = (x) => x.reduce((a, b) => a + b, 0);
    const means = new Map();
    const mean = (c, w) => {
      const key = JSON.stringify([c.key, w.key]);
      if (!means.has(key))
        means.set(key, sum(c.x.map((x, i) => x * w.x[i])) / sum(w.x));
      return means.get(key);
    };
    // Report differing order under aggregation only as a mathematical diagnostic.
    for (const [a, left] of cols.entries())
      for (const right of cols.slice(a + 1)) {
        if (out.length >= 8) break;
        const sign = left.x.map((v, i) => Math.sign(v - right.x[i]));
        if (!sign.every((x) => x === sign[0]) || sign[0] === 0) continue;
        const weights = cols.filter(
          (w) =>
            w !== left &&
            w !== right &&
            w.x.every((v) => v >= 0) &&
            sum(w.x) > 0,
        );

        const pairs = weights.flatMap((w) =>
          weights
            .filter(
              (z) =>
                z !== w &&
                Math.sign(mean(left, w) - mean(right, z)) === -sign[0],
            )
            .map((z) => [
              w.key,
              z.key,
              decimals(mean(left, w)),
              decimals(mean(right, z)),
            ]),
        );
        if (pairs.length)
          out.push({
            type: "分列加权可反转（列用途未核定）",
            columns: [left.key, right.key],
            separate: pairs.slice(0, 3),
            common: weights.map((w) => [
              w.key,
              decimals(mean(left, w)),
              decimals(mean(right, w)),
            ]),
          });
      }
    if (cols.length === 2 && names.length === 3 && rows.length <= 40) {
      const [a, b] = cols.map((c) => c.x),
        k = names.findIndex((x) => !cols.some((c) => c.key === x));
      if (a.every((v, j) => v < b[j])) {
        const overlap = [];
        for (let j = 0; j < rows.length; j++)
          for (let l = j + 1; l < rows.length; l++) {
            const length = Math.max(
              0,
              Math.min(b[j], b[l]) - Math.max(a[j], a[l]),
            );
            if (length) overlap.push([rows[j][k], rows[l][k], length]);
          }
        if (overlap.length)
          out.push({
            type: "按半开区间解释的两两交集长度（列用途未核定）",
            columns: cols.map((c) => c.key),
            nonzero: overlap.slice(0, 12),
          });
      }
    }
  }
  return out.slice(0, 8);
}

const keyOf = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
function origin(t, s) {
  const doc =
    t.library?.find((x) => x.url === s.url && x.time === s.at) ??
    t.library?.find((x) => x.url === s.url);
  return (
    s.archiveHash ||
    doc?.hash ||
    (s.url === "用户资料" ? "用户资料" : s.origin || s.url)
  );
}
export function materials(t) {
  const byHash = new Map(),
    versions = new Map(),
    titles = new Map(),
    links = [];
  for (const d of t.library || []) {
    if (byHash.has(d.hash))
      links.push({ type: "原件字节相同", a: byHash.get(d.hash), b: d.path });
    else byHash.set(d.hash, d.path);
    const older = d.url && versions.get(d.url);
    if (older && older.hash !== d.hash)
      links.push({ type: "同一地址内容变化", a: older.path, b: d.path });
    if (d.url) versions.set(d.url, d);
    const title = keyOf(d.title || "");
    const prev = titles.get(title);
    if (title.length > 12 && prev && prev.hash !== d.hash)
      links.push({ type: "同标题不同原件，版本待核", a: prev.path, b: d.path });
    titles.set(title, d);
  }
  const seen = new Map();
  for (const s of latest(t.sources)) {
    const k = origin(t, s);
    if (seen.has(k)) links.push({ type: "同一材料", a: seen.get(k), b: s.id });
    else seen.set(k, s.id);
    const text = keyOf(s.quote);
    if (text.length >= 16) {
      const other = seen.get("quote:" + text);
      if (other) links.push({ type: "相同引文", a: other, b: s.id });
      seen.set("quote:" + text, s.id);
    }
  }
  return { documents: byHash.size, links };
}

// Compare like-named numeric results, keeping session provenance. A discrepancy
// is a lead, not an automatic finding that one of the calculations is wrong.
export function comparisons(t, children) {
  const previous = new Map(),
    pairs = [];
  for (const session of [t, ...children.filter((x) => x?.report)]) {
    for (const c of session.calculations || []) {
      if (c.error) continue;
      const values = scores(c.output);
      if (!values) continue;
      const keys = Object.keys(values).sort();
      const signature = JSON.stringify(keys);
      const other = previous.get(signature);
      const item = { task: session.id, id: c.id, values };
      if (session === t || !other) previous.set(signature, item);
      if (!other) continue;
      const changed = keys.filter((k) => values[k] !== other.values[k]);
      const flipped = [];
      for (let i = 0; i < Math.min(32, keys.length); i++)
        for (let j = i + 1; j < Math.min(32, keys.length); j++) {
          const a = keys[i],
            b = keys[j];
          if (
            Math.sign(values[a] - values[b]) !==
            Math.sign(other.values[a] - other.values[b])
          )
            flipped.push([a, b]);
        }
      pairs.push({
        a: other.task,
        b: item.task,
        left: other.id,
        right: item.id,
        changed: changed.map((k) => [k, other.values[k], values[k]]),
        flipped,
      });
    }
  }
  return pairs;
}
export function cognition(t, children = []) {
  const claims = latest(t.claims),
    sources = latest(t.sources),
    graph = status(t);
  const concerns = [],
    edges = [],
    revisions = [];
  const index = new Map(claims.map((c) => [c.id, c]));
  for (const c of claims) {
    const id = c.id;
    const reached = new Set(),
      pending = [id];
    while (pending.length) {
      const k = pending.pop();
      if (reached.has(k)) continue;
      reached.add(k);
      pending.push(...(index.get(k)?.depends || []));
    }
    const chain = [...reached].map((k) => index.get(k)).filter(Boolean);
    const hypotheses = chain
      .filter(
        (x) =>
          ["假设", "未知"].includes(x.kind) ||
          ["争议", "撤回", "待验证"].includes(x.state),
      )
      .map((x) => x.id);
    const calculations = unique(chain.flatMap((x) => items(x.calculations)));
    const counter = unique(chain.flatMap((x) => x.against));
    const origins = unique(
      chain
        .flatMap((x) => x.support)
        .map((k) => sources.find((s) => s.id === k && s.verified))
        .filter(Boolean)
        .map((s) => origin(t, s)),
    );
    const gaps = [];
    if (hypotheses.length)
      gaps.push("含条件或未决前提 " + hypotheses.join("、"));
    if (counter.length) gaps.push("反方材料 " + counter.join("、"));
    if (t.stale.includes(id)) gaps.push("依赖已变化");
    if (c.assumptions?.length)
      gaps.push("显式假设 " + c.assumptions.map((x) => clip(x, 80)).join("、"));
    if (c.kind === "建议" || c.kind === "推论") {
      if (!c.depends.length) gaps.push("未登记推导前提");
      if (
        !c.against.length &&
        !c.alternatives?.length &&
        (!c.challenge || c.challenge === "未登记")
      )
        gaps.push("未登记竞争解释");
      if (!origins.length && !calculations.length)
        gaps.push("未关联原文或计算");
      if (c.kind === "建议" && !calculations.length)
        gaps.push("未关联比较实验");
    }
    for (const k of calculations) {
      const e = t.probes?.find((x) => x.id === k);
      if (e?.crossings?.length) gaps.push(k + " 存在数值次序变化");
      if (e?.unstable) gaps.push(k + " 未复现");
    }
    for (const [relation, keys] of [
      ["前提", c.depends],
      ["反证", c.against],
      ["竞争解释", items(c.alternatives)],
      ["实验", calculations],
    ])
      for (const k of keys) edges.push({ from: id, relation, to: k });
    if (
      gaps.length ||
      c.limit !== "未登记" ||
      c.challenge !== "未登记" ||
      c.alternatives?.length
    )
      concerns.push({
        id,
        kind: c.kind,
        text: c.text,
        gaps,
        origins: origins.length,
        calculations,
        alternatives: items(c.alternatives),
        challenge: c.challenge === "未登记" ? undefined : c.challenge,
        limit: c.limit === "未登记" ? undefined : c.limit,
        assumptions: c.assumptions,
      });
    const versions = t.claims.filter((x) => x.id === id);
    for (const [i, v] of versions.entries()) {
      if (i === 0) continue;
      const old = versions[i - 1];
      if (
        old.text !== v.text ||
        old.state !== v.state ||
        JSON.stringify(old.depends) !== JSON.stringify(v.depends)
      )
        revisions.push({
          id,
          version: v.version,
          from: old.text,
          before: old.state,
          to: v.text,
          after: v.state,
          reason: v.change,
          time: v.time,
        });
    }
  }
  const peer = children
    .filter((x) => x?.report)
    .map((x) => {
      const their = latest(x.sources).map((s) => origin(x, s));
      const common = unique([...their, ...x.library.map((d) => d.hash)]).filter(
        (k) =>
          sources.some((s) => origin(t, s) === k) ||
          t.library.some((d) => d.hash === k && d.child !== x.id),
      );
      return {
        id: x.id,
        role: x.role,
        scope: x.scope,
        model: x.selection,
        answer: clip(x.answer || x.report, 430),
        basis: x.context?.slice(0, 250),
        common: common.length,
        assumptions: x.assumptions || [],
        claims: latest(x.claims).map((c) => ({
          id: c.id,
          text: c.text,
          kind: c.kind,
          against: c.against,
        })),
        experiments: x.calculations.map((c) => c.id),
      };
    });
  const input = [t.question, t.context, ...t.inputs.map((x) => x.detail)].join(
    "\n",
  );
  return {
    graph,
    concerns,
    edges,
    revisions,
    peer,
    materials: materials(t),
    comparisons: comparisons(t, children),
    tables: profile(input),
    probes: t.probes || [],
    prior: t.baseline?.answer || t.baseline?.report?.slice(0, 250),
    unlinked: (t.calculations || [])
      .filter(
        (k) => !k.error && !claims.some((c) => c.calculations?.includes(k.id)),
      )
      .map((x) => x.id),
  };
}

export function observation(t, state) {
  const events = t.events.filter((e) => e.tool && !e.error);
  const last = events.at(-1);
  const repeated = last
    ? events.filter(
        (e) =>
          e.tool === last.tool &&
          e.detail === last.detail &&
          e.request === last.request,
      ).length
    : 0;
  const facts = {
    原件数: state.materials.documents,
    匹配引文: latest(t.sources).filter((s) => s.verified).length,
    判断: state.graph.length,
    实验: t.calculations.length,
    独立会话交付: state.peer.length,
    登记修订: state.revisions.length,
  };
  const prev = t.observations?.at(-1);
  const delta = Object.fromEntries(
    Object.keys(facts)
      .filter((k) => facts[k] !== (prev?.counts[k] || 0))
      .map((k) => [k, facts[k] - (prev?.counts[k] || 0)]),
  );
  const misses = latest(t.sources)
    .filter((s) => !s.verified)
    .slice(-4)
    .map((s) => feedback(t, s))
    .filter(Boolean);
  const data = {
    ...(misses.length ? { 引文定位差异: misses } : {}),
    ...(t.datasetNames?.length
      ? { 题面数据文件: t.datasetNames.slice(0, 20) }
      : {}),
    ...(state.prior ? { 延续前判断: clip(state.prior) } : {}),
    ...(state.tables.length ? { 输入数表统计: state.tables.slice(0, 3) } : {}),
    ...(state.materials.links.length
      ? { 材料关联: state.materials.links.slice(-4) }
      : {}),
    ...(repeated > 1 ? { 相同调用和结果次数: repeated } : {}),
    ...(state.concerns.length
      ? {
          判断登记: state.concerns
            .slice(-6)
            .map((c) => [
              c.id,
              clip(c.text, 66),
              c.gaps,
              c.alternatives.map((x) => clip(x, 50)),
              c.assumptions?.slice(0, 3).map((x) => clip(x, 70)),
            ]),
        }
      : {}),
    ...(state.comparisons.length
      ? {
          同名输出对照_口径待核: state.comparisons
            .slice(-3)
            .map((x) => [
              x.a.slice(0, 8) + "/" + x.left,
              x.b.slice(0, 8) + "/" + x.right,
              x.changed.slice(0, 4),
              x.flipped.slice(0, 4),
            ]),
        }
      : {}),
    ...(state.peer.length
      ? {
          独立观察: state.peer
            .slice(-3)
            .map((p) => [
              p.role,
              clip(p.answer),
              p.common + "份共享材料",
              p.assumptions.slice(0, 3).map((x) => clip(x, 70)),
            ]),
        }
      : {}),
    ...(state.edges.some((e) => e.relation === "反证")
      ? { 反证关联: state.edges.filter((e) => e.relation === "反证").slice(-6) }
      : {}),
    ...(state.unlinked.length
      ? { 未关联判断的计算: state.unlinked.slice(-5) }
      : {}),
    ...(state.probes.length
      ? {
          计算观测: state.probes.slice(-2).map((p) => ({
            id: p.id,
            n: p.runs?.length,
            范围: p.domain,
            数值排序变化: p.crossings?.slice(0, 5),
            输出极差: p.sensitivities
              ?.slice(0, 4)
              .map((x) => [x.name, Object.entries(x.spans).slice(0, 5)]),
            异常: p.note,
          })),
        }
      : {}),
    ...(state.revisions.length
      ? {
          判断修订: state.revisions
            .slice(-2)
            .map((r) => [r.id, r.before, r.after, clip(r.reason)]),
        }
      : {}),
    ...(t.caseIndex?.length
      ? {
          案例目录: "cases/index.json",
          可检索的已复核案例: t.caseIndex
            .slice(0, 5)
            .map((c) => [c.path, c.title]),
        }
      : {}),
    ...(t.library?.length
      ? {
          原件索引: t.library
            .slice(-2)
            .map((d) => [d.path, d.hash.slice(0, 12)]),
        }
      : {}),
  };
  const hash = digest(JSON.stringify([data, facts]));
  if (!Object.keys(data).length && !Object.keys(delta).length) return;
  return {
    time: Date.now(),
    counts: facts,
    hash,
    delta: prev?.hash === hash ? {} : delta,
    data,
  };
}
