import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { digest, replay, scores } from "./workspace.js";

function config(work, c, name) {
  const file = c.inputs.find((x) => x.name === "datasets/" + name + ".json");
  if (!file) return;
  if (!/^[a-f0-9]{64}$/.test(file.hash)) throw Error("输入校验失败");
  const raw = readFileSync(join(dirname(work), "inputs", file.hash));
  if (digest(raw) !== file.hash) throw Error("快照已变化");
  return JSON.parse(raw);
}
export function dimensions(values, bounds) {
  const axes = [];
  for (const [name, v] of Object.entries(values)) {
    if (!Number.isFinite(v)) continue;
    const range = bounds?.[name];
    if (bounds && !range) continue;
    if (range) {
      if (
        !Array.isArray(range) ||
        range.length !== 2 ||
        !range.every(Number.isFinite) ||
        range[0] > v ||
        range[1] < v ||
        range[0] >= range[1]
      )
        continue;
      const [low, high] = range;
      axes.push({
        name,
        v,
        declared: true,
        points: [
          low,
          low + (high - low) / 4,
          (high + low) / 2,
          high - (high - low) / 4,
          high,
        ],
      });
    } else {
      // Local numerical perturbations only. No assumption of feasibility.
      const step = Math.abs(v) * 0.01 || 0.01;
      axes.push({ name, v, declared: false, points: [v - step, v + step] });
    }
  }
  return axes;
}
export async function probe(work, t, c, signal) {
  if (
    !t.compute ||
    c.error ||
    !c.snapshot ||
    !c.inputs.some((x) => x.name === "datasets/parameters.json")
  )
    return;
  const orig = scores(c.output);
  if (!orig || Object.keys(orig).length > 32) return;
  const p = {
    id: c.id,
    time: Date.now(),
    runs: [],
    crossings: [],
    sensitivities: [],
  };
  try {
    const params = config(work, c, "parameters"),
      bounds = config(work, c, "ranges");
    const axes = dimensions(params, bounds);
    if (!axes.length) return;
    p.domain = bounds
      ? "声明区间（单变量取样）"
      : "局部数值扰动 ±1%（零值 ±0.01），可行性未核实";
    p.axes = axes.map(({ name, v, points }) => ({ name, v, points }));
    const deadline = Date.now() + 6500;
    const keys = Object.keys(orig).sort();
    async function check(name, value) {
      signal?.throwIfAborted();
      const left = deadline - Date.now();
      if (left <= 0 || p.runs.length >= 32)
        throw Error("达到单次诊断资源上限，结果仅覆盖已记录样本");
      const r = await replay(
        work,
        t,
        c.id,
        name === undefined ? {} : { [name]: value },
        { signal, transient: true, timeout: Math.min(left, 1800) },
      );
      const result = scores(r.output);
      if (
        r.error ||
        !result ||
        JSON.stringify(Object.keys(result).sort()) !== JSON.stringify(keys)
      )
        throw Error(r.error || "输出指标发生变化，无法比较");
      p.runs.push({ name, value, result });
      return result;
    }
    const base = await check();
    if (keys.some((k) => base[k] !== orig[k])) {
      p.unstable = true;
      p.note = "同输入未复现，停止参数比较";
      return p;
    }
    const spans = [];
    for (const axis of axes) {
      const { name, v, points } = axis;
      const samples = [{ x: v, y: base }];
      for (const x of points)
        if (x !== v && Number.isFinite(x))
          samples.push({ x, y: await check(name, x) });
      samples.sort((a, b) => a.x - b.x);
      p.sensitivities.push({
        name,
        spans: Object.fromEntries(
          keys.map((k) => {
            const ys = samples.map((a) => a.y[k]);
            return [k, Math.max(...ys) - Math.min(...ys)];
          }),
        ),
      });
      for (const [i, a] of keys.entries())
        for (const b of keys.slice(i + 1)) {
          const delta = (y) => y[a] - y[b];
          for (let j = 1; j < samples.length; j++) {
            const l = samples[j - 1],
              r = samples[j];
            if (Math.sign(delta(l.y)) === Math.sign(delta(r.y))) continue;
            const tie =
              delta(l.y) === 0 ? l.x : delta(r.y) === 0 ? r.x : undefined;
            if (
              tie !== undefined &&
              spans.some(
                (x) =>
                  x.name === name && x.a === a && x.b === b && x.tie === tie,
              )
            )
              continue;
            spans.push({ name, a, b, l, r, tie });
          }
        }
    }
    for (const { name, a, b, l, r, tie } of spans)
      p.crossings.push({
        name,
        a,
        b,
        interval: tie === undefined ? [l.x, r.x] : [tie, tie],
        difference:
          tie === undefined ? [l.y[a] - l.y[b], r.y[a] - r.y[b]] : [0, 0],
      });
    // Refine a sign bracket, without inferring continuity or a unique root.
    for (const edge of p.crossings.slice(0, 3)) {
      if (edge.interval[0] === edge.interval[1]) continue;
      for (let j = 0; j < 7 && p.runs.length < 32; j++) {
        const mid = (edge.interval[0] + edge.interval[1]) / 2;
        if (edge.interval.includes(mid)) break;
        const y = await check(edge.name, mid);
        const diff = y[edge.a] - y[edge.b];
        if (!diff) {
          edge.interval = [mid, mid];
          edge.difference = [0, 0];
          break;
        }
        const side = Math.sign(diff) === Math.sign(edge.difference[0]) ? 0 : 1;
        edge.interval[side] = mid;
        edge.difference[side] = diff;
      }
    }
    return p;
  } catch (e) {
    if (signal?.aborted) return;
    p.note = e.message;
    return p;
  }
}
