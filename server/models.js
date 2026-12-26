import { splitRuns } from "./worlds.js";
import fs from "node:fs";
import { join, dirname } from "node:path";
import { snapshot, digest, replay, scores, init } from "./workspace.js";
import { latest } from "./domain.js";

// This is a syntactic index, not an inference about what a number means.
// Restrict mutation to simple, unique assignments in a quoted Python heredoc.
export function literals(command) {
  if (
    !/^python(?:3)?\s+(?:-\s+)?<<\s*'([A-Za-z_]\w*)'\n[\s\S]*\n\1\s*$/.test(
      command,
    )
  )
    return [];
  const vars = [];
  for (const m of command.matchAll(
    /^([A-Za-z_]\w*)\s*=[ \t]*([-+]?\d[\d_]*(?:\.\d+)?(?:[Ee][+-]?\d+)?)[ \t]*(?:#.*)?$/gm,
  )) {
    const value = Number(m[2].replaceAll("_", ""));
    if (Number.isFinite(value))
      vars.push({
        name: m[1],
        value,
        start: m.index + m[0].indexOf(m[2], m[1].length),
        length: m[2].length,
      });
  }
  return vars.filter((a) => vars.filter((b) => a.name === b.name).length === 1);
}
export function vary(command, values) {
  const vars = literals(command);
  if (
    Object.entries(values).some(
      ([k, v]) => !Number.isFinite(v) || !vars.some((a) => a.name === k),
    )
  )
    throw Error("常量不匹配");
  for (const a of vars.reverse())
    if (Object.hasOwn(values, a.name))
      command =
        command.slice(0, a.start) +
        values[a.name] +
        command.slice(a.start + a.length);
  return command;
}
const clip = (x, n = 200) => String(x || "").slice(0, n);
export function difference(a, b) {
  const left = scores(a),
    right = scores(b);
  const changes = [],
    reversals = [];
  if (left && right) {
    const keys = Object.keys(left)
      .filter((k) => Object.hasOwn(right, k))
      .slice(0, 32);
    for (const [i, k] of keys.entries()) {
      if (left[k] !== right[k]) changes.push([k, left[k], right[k]]);
      for (const l of keys.slice(i + 1))
        if (Math.sign(left[k] - left[l]) !== Math.sign(right[k] - right[l]))
          reversals.push([k, l, left[k] - left[l], right[k] - right[l]]);
    }
  }
  const lines = a.trim().split("\n"),
    after = b.trim().split("\n");
  const sample = [];
  for (
    let i = 0;
    i < Math.max(lines.length, after.length) && sample.length < 6;
    i++
  )
    if (lines[i] !== after[i])
      sample.push([i + 1, clip(lines[i]), clip(after[i])]);
  return { changes, reversals: reversals.slice(0, 10), sample };
}
export async function stress(work, t, c, signal) {
  const all = literals(c.command).filter((v) => v.value !== 0);
  const vars = all.slice(0, 5);
  if (!vars.length || c.error || !c.snapshot) return;
  const result = {
    id: c.id,
    hash: digest(c.command),
    runs: [],
    time: Date.now(),
    environment: process.version,
    domain: "脚本常量缩放，未验证现实可行性",
  };
  const end = Date.now() + 6000;
  const cache = new Map();
  const execute = async (values) => {
    const key = JSON.stringify(values);
    if (cache.has(key)) return cache.get(key);
    const timeout = Math.min(end - Date.now(), 1600);
    if (timeout <= 0) throw Error("本次诊断预算用尽");
    const command = vary(c.command, values);
    const r = await replay(
      work,
      t,
      c.id,
      {},
      { command, transient: true, timeout, signal },
    );
    if (r.error) throw Error(r.error);
    cache.set(key, r.output.trim());
    return cache.get(key);
  };
  try {
    const base = await execute({});
    if (base !== c.output.trim()) {
      result.note = "原输出未复现";
      return result;
    }
    try {
      result.splits = await splitRuns(c, all.slice(0, 32), execute);
    } catch (e) {
      if (signal?.aborted) return;
      result.splitError = e.message;
    }
    const combinations = vars.flatMap((v) =>
      [0.5, 2].map((k) => ({ [v.name]: v.value * k })),
    );
    if (vars.length > 1)
      combinations.push(
        Object.fromEntries(
          vars.map((v, i) => [v.name, v.value * (i % 2 ? 2 : 0.5)]),
        ),
      );
    for (const values of combinations) {
      try {
        const output = await execute(values);
        result.runs.push({
          values,
          outputHash: digest(output),
          ...difference(base, output),
        });
      } catch (e) {
        if (signal?.aborted || Date.now() >= end) throw e;
        result.runs.push({ values, error: e.message });
      }
    }
  } catch (e) {
    if (signal?.aborted) return;
    result.note = e.message;
  }
  return result;
}
export function recordPoint(work, t, leaf, tool) {
  if (!/^[a-f0-9-]{8,64}$/.test(leaf) || t.points?.some((p) => p.leaf === leaf))
    return;
  const inputs = snapshot(work, true);
  const state = {};
  for (const k of [
    "library",
    "calculations",
    "history",
    "claims",
    "sources",
    "nodes",
    "predictions",
    "open",
    "answer",
    "stop",
    "datasetNames",
    "responses",
    "inputs",
    "stale",
    "stress",
    "worlds",
    "worldHistory",
    "revision",
    "revisionLog",
    "lineage",
    "probes",
    "replays",
  ])
    if (t[k] !== undefined) state[k] = t[k];
  state.events = t.events.filter((e) => e.tool === "original");
  const raw = JSON.stringify({ state, inputs });
  const hash = digest(raw);
  const dir = join(dirname(work), "points");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(join(dir, hash), raw, { mode: 0o600 });
  (t.points ??= []).push({
    leaf,
    tool,
    time: Date.now(),
    hash,
    files: inputs.length,
    versions: t.history.length,
    calculations: t.calculations.length,
  });
  return true;
}
export function restorePoint(work, parent, child, leaf) {
  const p = parent.points?.find((p) => p.leaf === leaf);
  if (!p) throw Error("断点不存在");
  const src = join(dirname(dirname(work)), parent.id);
  const raw = fs.readFileSync(join(src, "points", p.hash));
  if (digest(raw) !== p.hash) throw Error("断点校验失败");
  const { state, inputs } = JSON.parse(raw);
  init(work);
  const dest = join(dirname(work), "inputs");
  fs.mkdirSync(dest, { recursive: true });
  const copied = new Set();
  for (const { name, hash } of [
    ...inputs,
    ...state.calculations.flatMap((c) => c.inputs),
  ]) {
    if (
      !/^[a-f0-9]{64}$/.test(hash) ||
      name.startsWith("/") ||
      name.split("/").includes("..")
    )
      throw Error("快照无效");
    if (!copied.has(hash)) {
      const bytes = fs.readFileSync(join(src, "inputs", hash));
      if (digest(bytes) !== hash) throw Error("断点文件已更改");
      fs.writeFileSync(join(dest, hash), bytes);
      copied.add(hash);
    }
  }
  for (const { name, hash } of inputs) {
    fs.mkdirSync(dirname(join(work, name)), { recursive: true });
    fs.copyFileSync(join(dest, hash), join(work, name));
  }
  Object.assign(child, state, {
    originLeaf: leaf,
    initialCalculations: state.calculations.length,
  });
}
export function modelView(t) {
  return {
    decision: clip(t.answer || t.report, 500),
    claims: latest(t.claims)
      .slice(-6)
      .map((x) => [x.id, clip(x.text), x.assumptions, x.depends]),
    predictions: latest(t.predictions).slice(-3),
    calculations: t.calculations.slice(-4).map((c) => ({
      id: c.id,
      hash: digest(c.command),
      constants: literals(c.command).map((x) => [x.name, x.value]),
      output: clip(c.output, 500),
      failed: c.error,
    })),
  };
}
export function compareModels(t, children) {
  return children
    .filter((c) => c && (c.answer || c.report || c.calculations.length))
    .map((c) => {
      const diffs = [];
      for (const a of t.calculations.slice(-6))
        for (const b of c.calculations
          .slice(c.initialCalculations || 0)
          .slice(-6)) {
          if (a.error || b.error) continue;
          const d = difference(a.output, b.output);
          const common = a.inputs
            .filter((x) => b.inputs.some((y) => y.hash === x.hash))
            .map((x) => x.name);
          if (
            d.changes.length ||
            d.reversals.length ||
            digest(a.command) === digest(b.command)
          )
            diffs.push({ a: a.id, b: b.id, common, ...d });
        }
      return {
        id: c.id,
        origin: c.originLeaf,
        model: c.selection,
        state: c.state,
        sharedSources: t.library
          .filter((x) => c.library.some((y) => y.hash === x.hash))
          .map((x) => x.path),
        ...modelView(c),
        diffs,
      };
    });
}
export function environment(t, children) {
  const peers = compareModels(t, children);
  const last = t.stress?.slice(-2).map((s) => ({
    id: s.id,
    domain: s.domain,
    note: s.note,
    runs: s.runs
      .filter((r) => r.sample?.length)
      .slice(0, 10)
      .map((r) => [r.values, r.reversals, r.sample.slice(-2)]),
  }));
  const points = t.points || [];
  return {
    ...(points.length && {
      历史分叉点: [
        ...new Set([
          points[0],
          ...points.filter((p, i) => points[i + 1]?.versions > p.versions),
          ...points.slice(-5),
        ]),
      ]
        .slice(-12)
        .map((p) => [p.leaf, p.tool, p.versions, p.calculations]),
    }),
    ...(last?.length && { 隔离复算: last }),
    ...(peers.length && {
      分支观测: peers.slice(-3).map((p) => ({
        ...p,
        sharedSources: p.sharedSources.slice(0, 5),
        diffs: p.diffs.slice(-2),
      })),
    }),
    ...(t.replays?.length && {
      实验对比: t.replays.slice(-2).map((r) => [r.id, r.error, r.diff]),
    }),
  };
}

export function forkFiles(root, parent, child, leaf) {
  const src = join(root, parent.id);
  const lines = fs.readFileSync(join(src, "pi.jsonl"), "utf8").split("\n");
  const prefix = [];
  for (const line of lines) {
    if (!line) continue;
    prefix.push(line);
    const e = JSON.parse(line);
    if (e.id === leaf) {
      // Some Pi versions persist a tool declaration entry after the result.
      while (
        prefix.length &&
        JSON.parse(prefix.at(-1)).message?.role === "system"
      )
        prefix.pop();
      if (
        !prefix.length ||
        !["user", "toolResult"].includes(
          JSON.parse(prefix.at(-1)).message?.role,
        )
      )
        throw Error("断点类型不支持续跑");
      restorePoint(join(root, child.id, "work"), parent, child, leaf);
      fs.writeFileSync(
        join(root, child.id, "prefix.jsonl"),
        prefix.join("\n") + "\n",
        { mode: 0o600 },
      );
      return;
    }
  }
  throw Error("找不到 Pi 会话断点");
}
