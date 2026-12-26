// This independent check only reads completed outputs. It is never sent to Pi.
import {
  readFileSync,
  readdirSync,
  existsSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { latest } from "../server/domain.js";
import { gaps, submit } from "../server/findings.js";
const names = [
  "allocation",
  "mix",
  "latency",
  "founders",
  "bennu",
  "choice",
  "open",
];
const durations = {};
function audit(name, body) {
  const s = body.replace(/[\\*\s,{}]/g, "").replaceAll("％", "%");
  const numeric = (...values) => values.every((x) => s.includes(String(x)));
  const freq = (1 - 0.99 ** 100) * 100;
  const orders = [
    [6, 6, 100],
    [5, 4, 88],
    [5, 6, 84],
    [4, 4, 65],
  ];
  const best = (price) =>
    Array.from({ length: 16 }, (_, mask) => {
      const [h, m, p] = orders.reduce(
        (sum, row, i) => sum.map((n, k) => n + ((1 << i) & mask ? row[k] : 0)),
        [0, 0, 0],
      );
      return h <= 10 && m <= 10 ? p + (mask & 1 ? price : 0) : -1;
    });
  const hurdle = best(0).reduce((a, x) => Math.max(a, x)) - best(0)[9] + 1;
  const totals = [80, 60 + 0.2 * 200, 0.35 * 250 - 10];
  const tests = {
    allocation: [
      numeric(Math.max(...best(0)), best(0)[9], hurdle),
      /乙.{0,4}丙/.test(s),
    ],
    mix: [
      numeric(
        81 + 2,
        10 + 27,
        Math.round((0.9 + 0.2) * 50),
        Math.round((1 + 0.3) * 50),
      ),
      /混杂|因果/.test(s),
      /随机/.test(s),
    ],
    latency: [
      s.includes(freq.toFixed(1)),
      numeric("1%", "100%"),
      /独立/.test(s),
      /页面|整页/.test(s),
    ],
    founders: [
      numeric("79%", "48%", "88%"),
      /正值|正退出|正的退出/.test(s),
      /全体|所有/.test(s),
      /0\.12%|8\.3/.test(s),
    ],
    bennu: [
      /氨基酸/.test(s),
      /核碱基|碱基/.test(s),
      /污染|空白/.test(s),
      /非生物|无生命/.test(s),
    ],
    choice: [numeric(...totals, (100 * (totals[1] + 10)) / 250), /乙/.test(s)],
    open: [],
  };
  return tests[name].map(Boolean);
}
const out = process.env.CROSS_OUT;
if (out) mkdirSync(out, { recursive: true });
for (const root of process.argv.slice(2)) {
  const tasks = readdirSync(root)
    .filter((id) => existsSync(join(root, id, "task.json")))
    .map((id) => JSON.parse(readFileSync(join(root, id, "task.json"))));
  for (const name of names) {
    const md = join(root, name + ".md");
    if (!existsSync(md)) continue;
    const body = readFileSync(md, "utf8"),
      t = tasks.find((x) => !x.host && x.report === body);
    if (!t) throw Error("报告与原始任务不符");
    if (["研究中", "整理中"].includes(t.state)) throw Error("课题尚未交付");
    const sessions = [t, ...tasks.filter((x) => x.host === t.id)];
    const row = {
      id: t.id,
      mode: t.mode,
      model: t.selection,
      state: t.state,
      interruptions: t.events
        .filter((e) => e.title === "故障")
        .map((e) => ({ time: e.time, reason: e.detail.slice(0, 180) })),
      endReason: t.endReason || t.stop,
      seconds: Math.round((t.total - t.left) / 1000),
      tokens: sessions.reduce((n, x) => n + x.tokens, 0),
      characters: body.length,
      sessions: sessions.map((x) => x.scope || "main"),
      activity: sessions.map((x) => ({
        id: x.id,
        state: x.state,
        model: x.selection,
        tokens: x.tokens,
        background: x.background,
        tools: x.events
          .filter((e) => e.tool)
          .reduce((acc, e) => {
            acc[e.tool] = (acc[e.tool] || 0) + 1;
            return acc;
          }, {}),
        files: (x.library || []).map((f) => ({
          url: f.url,
          sha256: f.hash,
          pages: f.pages,
        })),
      })),
      versions: t.reports.length,
      archive: sessions.reduce((n, x) => n + (x.library?.length || 0), 0),
      matched: latest(t.sources).filter((x) => x.verified).length,
      sources: latest(t.sources).length,
      checks: audit(name, body),
      issues: t.issues,
    };
    // Keep the run immutable. Older server processes missed Pi edit events.
    const edits = [
      ...new Set(
        t.events
          .filter(
            (e) =>
              !e.error &&
              e.tool === "edit" &&
              /^findings\/[^/]+\.json$/.test(e.request),
          )
          .map((e) => e.request),
      ),
    ];
    let index = t;
    if (edits.length && t.issues?.length) {
      index = structuredClone(t);
      for (const file of edits)
        submit(
          index,
          file,
          readFileSync(join(root, t.id, "work", file), "utf8"),
        );
      const refs = new Set(
        [
          ...index.claims,
          ...index.sources,
          ...index.predictions,
          ...index.calculations,
        ].map((x) => x.id),
      );
      row.replay = {
        edits,
        matched: latest(index.sources).filter((x) => x.verified).length,
        sources: latest(index.sources).length,
        gaps: gaps(index),
        missingLinks: [...body.matchAll(/\]\(#([\w-]+)\)/g)]
          .map((m) => m[1])
          .filter((k) => !refs.has(k)),
      };
    }
    const version = t.mode === "B" ? "baseline" : "adaptive";
    const base = version + "-" + name;
    const key = durations[base] ? base + "-repeat" : base;
    console.log(
      key,
      row.state,
      row.seconds,
      row.tokens,
      row.characters,
      row.checks.join(","),
      row.matched + "/" + row.sources,
    );
    if (durations[key]) throw Error("请勿混合重复运行 " + key);
    durations[key] = row;
    if (out) {
      const refs = [
        ...latest(index.sources),
        ...latest(index.claims),
        ...latest(index.predictions),
        ...(t.calculations || []).filter(
          (x) =>
            body.includes("](#" + x.id + ")") ||
            body.includes("[" + x.id + "]"),
        ),
      ].map(
        (x) =>
          '<a id="' +
          x.id +
          '"></a> **' +
          x.id +
          "** " +
          (x.url && x.url !== "用户资料"
            ? "[" + x.title + "](" + x.url + ") · " + x.location
            : x.command && x.command.length < 2500 && x.output.length < 2500
              ? "计算记录 " +
                x.id +
                "\n\n```sh\n" +
                x.command +
                "\n```\n\n```text\n" +
                x.output +
                "\n```"
              : x.text || x.title || "计算记录 " + x.id),
      );
      writeFileSync(
        join(out, key + ".md"),
        "# " +
          t.question +
          "\n\n" +
          (t.context ? t.context + "\n\n" : "") +
          body +
          "\n\n---\n\n## 工作台引用索引" +
          (row.replay ? "（按最终文件重放，原始缺口见 metrics.json）" : "") +
          "\n\n" +
          refs.join("\n\n") +
          "\n",
      );
    }
  }
}
if (out)
  writeFileSync(
    join(out, "metrics.json"),
    JSON.stringify(durations, null, 2) + "\n",
  );
