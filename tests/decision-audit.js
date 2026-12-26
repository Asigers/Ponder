// Read-only evaluator. Neither these checks nor their answers enter a Pi workspace.
import fs from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { latest } from "../server/domain.js";
const root = process.env.DATA_ROOT || ".ponder-eval";
const out = process.env.TRIAL_OUT || "docs/acceptance/decision";
fs.mkdirSync(out, { recursive: true });
const sets = {
  "decision-study": ["freight", "water", "systems", "media", "stable"],
  "model-trial": ["sorter"],
  initiative: ["sky"],
  "initiative-debt": ["debt"],
};
const load = (f) => JSON.parse(fs.readFileSync(f));
const sha = (s) => createHash("sha256").update(s).digest("hex");
const results = {},
  seeds = {},
  builds = {};
const verify = (key, s) => {
  const r = s.replace(/[,，*\s]/g, "");
  const numbers = (...xs) => xs.every((x) => r.includes(String(x)));
  switch (key) {
    case "freight":
      return numbers(
        (10 * 650 + 20 * 350) / 1000,
        (9 * 650 + 17 * 350) / 1000,
        1700,
      );
    case "systems":
      return numbers(
        Math.min(95, 88) - Math.max(60, 70),
        Math.max(0, Math.min(95, 130) - Math.max(60, 95)),
      );
    case "water":
      return numbers(112 - 16, 105 - 0.03 * 100, 17);
    case "stable":
      return numbers(600 * 7 + 750 - 250, 600 * 8, 100);
    case "sorter":
      return numbers(95 - 21, 86 - 0.25 * 16, 10);
    case "media":
      return /同一|同批|同源/.test(s) && s.includes("满意度");
    case "sky":
      return /碰撞/.test(s) && /尘/.test(s);
    case "debt":
      return /2[.]2/.test(s);
  }
};
for (const [set, names] of Object.entries(sets)) {
  for (const arm of set === "decision-study"
    ? ["seed", "control", "new"]
    : ["control", "new"]) {
    const dir = join(root, set, arm);
    if (set === "decision-study" && fs.existsSync(join(dir, "build.json")))
      builds[arm] = load(join(dir, "build.json"));
    for (const key of names) {
      const idx = join(dir, key + ".json");
      if (!fs.existsSync(idx)) continue;
      const { id } = load(idx),
        task = (id) => load(join(dir, id, "task.json")),
        t = task(id);
      if (["研究中", "整理中"].includes(t.state)) continue;
      const sessions = [t, ...t.children.map(task)];
      if (arm === "seed") seeds[key] = t;
      if (t.parent) {
        assert.equal(t.parent, seeds[key].id);
        assert.equal(t.baseline.report, seeds[key].report);
      }
      const label = arm + "-" + key;
      const subject = JSON.stringify([
        t.question,
        t.context,
        t.selection,
        t.total,
        t.baseline?.report,
      ]);
      const previous = results["control-" + key];
      if (arm === "new" && previous) assert.equal(previous.input, sha(subject));
      const materials = latest(t.sources);
      const row = (results[label] = {
        id,
        model: t.selection,
        input: sha(subject),
        body: sha(t.report),
        state: t.state,
        issues: t.issues,
        limit: t.total / 1000,
        seconds: Math.round((t.total - t.left) / 1000),
        end: t.endReason || t.stop,
        tokens: sessions.reduce((s, x) => s + (x.tokens || 0), 0),
        characters: t.report.length,
        versions: t.reports.length,
        matched: materials.filter((x) => x.verified).length,
        sources: materials.length,
        unmatched: materials.filter((x) => !x.verified).map((x) => x.id),
        published: t.history
          .filter((x) => x.time >= t.created && x.delta?.answer)
          .map((x) => ({ time: x.time, answer: x.delta.answer })),
        probeRuns: (t.probes || []).reduce((n, x) => n + x.runs.length, 0),
        observations: (t.observations || []).map((x) => ({
          time: x.time,
          delta: x.delta,
          keys: Object.keys(x.data),
        })),
        sessions: sessions.map((x) => ({
          id: x.id,
          scope: x.scope || "main",
          state: x.state,
          tokens: x.tokens,
          observations: (x.observations || []).map((o) => ({
            time: o.time,
            keys: Object.keys(o.data),
          })),
          peerEvents: x.events
            .filter((e) => e.child || e.title.startsWith("独立会话 ·"))
            .map((e) => ({ time: e.time, action: e.title.slice(0, 42) })),
          tools: x.events
            .filter((e) => e.tool)
            .reduce((acc, e) => {
              acc[e.tool] = (acc[e.tool] || 0) + 1;
              return acc;
            }, {}),
          documents: x.library.map((d) => ({ url: d.url, hash: d.hash })),
        })),
        firstPublished: t.history.find(
          (x) => x.time >= t.created && x.delta?.answer,
        )?.delta.answer,
        matchedCheck: arm === "seed" ? null : verify(key, t.report),
      });
      const refs = [
        ...materials,
        ...latest(t.claims),
        ...t.calculations.filter((k) => t.report.includes("](#" + k.id + ")")),
      ].map((x) => {
        const detail =
          x.url && x.url !== "用户资料"
            ? "[" + x.title + "](" + x.url + ") · " + x.location
            : x.text || x.title || "隔离计算";
        return (
          '<a id="' +
          x.id +
          '"></a> **' +
          x.id +
          "** " +
          (x.url && !x.verified ? "（未匹配）" : "") +
          detail
        );
      });
      const signals = (t.observations || [])
        .filter((x) => x.data.输入数表统计 || x.data.计算观测)
        .map((x) =>
          JSON.stringify(
            { tables: x.data.输入数表统计, probes: x.data.计算观测 },
            null,
            2,
          ),
        );
      const doc = [
        "# " + t.question,
        t.context,
        t.parent ? "[共同初始报告](seed-" + key + ".md)" : "",
        "## Pi 交付正文",
        t.report || "未交付",
        "---",
        "## 登记索引",
        ...refs,
        ...new Set(
          signals.map((s) => "## 工作台数值观测\n\n```json\n" + s + "\n```"),
        ),
      ]
        .filter(Boolean)
        .join("\n\n");
      fs.writeFileSync(join(out, label + ".md"), doc + "\n");
      console.log(
        label,
        row.state,
        row.seconds,
        row.tokens,
        row.matched + "/" + row.sources,
        row.matchedCheck,
      );
    }
  }
}
fs.writeFileSync(
  join(out, "metrics.json"),
  JSON.stringify({ builds, results }, null, 2) + "\n",
);
