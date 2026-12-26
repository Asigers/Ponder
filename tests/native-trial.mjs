import fs from "node:fs";
import { resolve, join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
const [folder, arm, key] = process.argv.slice(2);
assert(["control", "new"].includes(arm));
const base = resolve(folder, key),
  root = join(base, arm),
  bin = resolve("tests/pi-continue.mjs");
const seed = ".ponder-eval/decision-study/seed/";
const histories = {
  prior: [".ponder/761967d0-e8df-4143-aa54-5149e3697f1c", "9d2cbeca"],
  wealth: [
    ".ponder-eval/cross-adaptive-1798028743500/ecf8af9a-7ac0-4df6-baf3-e28ee114b3f8",
    "f32831ba",
  ],
  stable: [seed + "d737fb93-e7ab-4543-b622-2c12f2fc6133", "2bd4e1e6"],
  systems: [seed + "7ff03df4-0c01-4b53-89bc-3900ad18bc67", "30346900"],
};
const worlds = process.env.PONDER_WORLDS === "1";
const modelStudy = process.env.PONDER_MODEL_STUDY === "1";
const questions = worlds
  ? JSON.parse(fs.readFileSync("tests/world-questions.json"))
  : modelStudy
    ? JSON.parse(fs.readFileSync("tests/model-blind.json"))
    : {
        coin: "两个人共用一串公平硬币的独立抛掷结果，甲等到正正反就赢，乙等到反正正就赢，谁先出现谁赢。选哪边胜率高？",
        shuttle:
          "园区两辆班车各自每隔30分钟发一次车，每天各自独立随机确定发车相位，当天不再变化。每天有大量员工在稳定运行期间均匀随机到站，乘先到的车。长期平均每人等车多久？",
        stock:
          "一家小店每天开门前订鲜花，每束进价6元、售价10元，当日未售出的花作废。每天需求独立且在0到100束的整数间等概率。开门前有一次免费追加订货机会，此时能提前知道当天需求是奇数还是偶数。首单至少订30束。怎样订货能让期望利润最高？",
      };
const read = (p) => fs.readFileSync(p, "utf8"),
  json = (p) => JSON.parse(read(p)),
  sha = (b) => createHash("sha256").update(b).digest("hex");
fs.mkdirSync(base, { recursive: true });
fs.mkdirSync(root);
let id,
  n = 0,
  meta = { key, arm };
if (histories[key]) {
  process.env.TRIAL_SDK = join(
    execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(),
    "@earendil-works/pi-coding-agent/dist",
  );
  const { SessionManager } = await import(process.env.TRIAL_SDK + "/index.js");
  const [src, leaf] = histories[key],
    t = json(src + "/task.json");
  id = t.id;
  const dir = join(root, id),
    work = join(dir, "work");
  for (const sub of [
    "sources",
    "findings",
    "notes",
    "datasets",
    "calculations",
    "calc",
    "cases",
  ])
    fs.mkdirSync(join(work, sub), { recursive: true });
  const lines = read(src + "/pi.jsonl")
      .trim()
      .split("\n"),
    entries = lines.map(JSON.parse);
  n = entries.findIndex((e) => e.id === leaf) + 1;
  assert.equal(entries[n - 1].message.role, "toolResult");
  const prefix = join(base, "prefix.jsonl"),
    raw = lines.slice(0, n).join("\n") + "\n";
  fs.writeFileSync(root + "/prefix.tmp", raw);
  fs.renameSync(root + "/prefix.tmp", prefix);
  assert.equal(read(prefix), raw);
  const fork = SessionManager.forkFrom(prefix, work, dir);
  assert.equal(fork.getLeafId(), leaf);
  fs.renameSync(fork.getSessionFile(), dir + "/pi.jsonl");
  assert.deepEqual(
    read(dir + "/pi.jsonl")
      .trim()
      .split("\n")
      .slice(1)
      .map(JSON.parse),
    entries.slice(1, n),
  );
  const h = t.history[key === "stable" ? 1 : 0],
    cut = h.time;
  assert(Math.abs(cut - Date.parse(entries[n - 1].timestamp)) < 10);
  for (const k of [
    "history",
    "events",
    "nodes",
    "library",
    "sources",
    "claims",
    "predictions",
    "calculations",
  ])
    t[k] = t[k].filter((x) => x.time <= cut);
  if (t.observations)
    t.observations = t.observations.filter((x) => x.time <= cut);
  for (const node of t.nodes)
    if (node.time === cut)
      node.state = h.delta.nodes.find((x) => x.id === node.id).state;
  Object.assign(t, {
    answer: h.answer,
    open: h.open,
    stop: h.delta.stop || "",
    left: t.total - (cut - t.created),
    started: null,
    state: "暂停",
    closing: false,
    updated: cut,
    report: "",
    reports: [],
    issues: [],
    error: "",
    quota: false,
    stale: [],
    calculationErrors: [],
    operation: "",
    preview: "",
    tokens: 0,
  });
  const copy = (p) => {
    fs.mkdirSync(dirname(join(dir, p)), { recursive: true });
    fs.copyFileSync(join(src, p), join(dir, p));
  };
  for (const c of t.children) {
    assert(json(dirname(src) + "/" + c + "/task.json").updated <= cut);
    fs.cpSync(dirname(src) + "/" + c, join(root, c), { recursive: true });
    copy("work/notes/" + c + ".md");
  }
  for (const l of t.library)
    for (const f of [l.file, l.path, l.path.replace(/\.txt$/, ".json")])
      copy("work/" + f);
  for (const c of t.calculations) {
    copy("work/calculations/" + c.id + ".json");
    for (const a of c.inputs) {
      copy("inputs/" + a.hash);
      if (a.name.startsWith("datasets/")) copy("work/" + a.name);
      assert.equal(sha(fs.readFileSync(join(work, a.name))), a.hash);
    }
  }
  let data;
  for (const e of entries.slice(0, n))
    for (const call of e.message?.content || []) {
      const a = call.arguments;
      if (!a?.path?.startsWith("findings/")) continue;
      if (call.name === "write") data = a.content;
      if (call.name === "edit")
        for (const edit of a.edits) {
          assert(data.includes(edit.oldText));
          data = data.replace(edit.oldText, () => edit.newText);
        }
      if (data) fs.writeFileSync(join(work, a.path), data);
    }
  assert.equal(JSON.parse(data).answer, h.answer);
  fs.writeFileSync(dir + "/task.json", JSON.stringify(t));
  const files = fs
    .readdirSync(work, { recursive: true })
    .sort()
    .filter((f) => fs.statSync(join(work, f)).isFile())
    .map((f) => [f, sha(fs.readFileSync(join(work, f)))]);
  Object.assign(meta, {
    leaf,
    n,
    source: src,
    session: fork.getSessionId(),
    prefix: sha(raw),
    workspace: sha(JSON.stringify(files)),
    task: sha(JSON.stringify(t)),
    left: t.left,
    files: files.length,
  });
} else assert(questions[key]);
if (worlds && arm === "control") {
  const control = resolve(".ponder-eval/worlds/control");
  execFileSync(
    "shasum",
    ["-a", "256", "-c", resolve(".ponder-eval/worlds/control.sha")],
    { cwd: control },
  );
  assert.equal(
    read("docs/requirements.md"),
    read(join(control, "docs/requirements.md")),
  );
  process.chdir(control);
} else if (arm === "control") {
  const control = resolve(
    modelStudy ? ".ponder-eval/model-control" : ".ponder-eval/native-control",
  );
  for (const [file, hash] of Object.entries(
    json(modelStudy ? "tests/model-lock.json" : "tests/control-sha256.json"),
  ))
    assert.equal(
      sha(
        fs.readFileSync(file.startsWith("tests/") ? file : join(control, file)),
      ),
      hash,
    );
  for (const f of ["server/autonomous.md", "docs/requirements.md"])
    assert.equal(read(f), read(join(control, f)));
  assert(!fs.lstatSync(join(control, ".compute")).isSymbolicLink());
  process.chdir(control);
}
const { engine } = await import(resolve("server/engine.js")),
  { launch } = await import(resolve("server/pi.js")),
  { active, remaining } = await import(resolve("server/domain.js"));
const blocked = [];
const app = engine(
  root,
  () => {},
  (...args) => {
    // The engine can enter finish from inside an event at the deadline.
    // Never launch a second Pi process for that transition.
    if (args[0] === join(root, id || "", "work") && app.tasks.get(id)?.closing)
      return {
        online: false,
        send(type) {
          blocked.push(type);
        },
        kill() {},
      };
    const native = n && args[0] === join(root, id, "work"),
      prev = process.env.PI_BIN;
    if (native) process.env.PI_BIN = bin;
    const pi = launch(...args);
    if (prev) process.env.PI_BIN = prev;
    else delete process.env.PI_BIN;
    let sent = false;
    return {
      ...pi,
      send(type, ...rest) {
        if (type === "prompt" && (native || sent)) {
          blocked.push(type);
          if (sent && args[0] === join(root, id || "", "work"))
            queueMicrotask(() => {
              if (t.state === "研究中") app.action(t, { action: "pause" });
            });
          sent = true;
          return;
        }
        if (type === "prompt") sent = true;
        pi.send(type, ...rest);
      },
    };
  },
);
let t;
if (n) {
  t = app.tasks.get(id);
  if (worlds) t.left = Math.min(t.left, 6 * 60000);
  app.action(t, { action: "resume", parallel: modelStudy && arm === "new" });
} else
  t = app.create({
    question: questions[key],
    minutes: worlds ? 6 : modelStudy ? 7 : 5,
    parallel: modelStudy && arm === "new",
    offline: !(modelStudy || worlds),
    selection:
      worlds && process.env.TRIAL_MODEL
        ? process.env.TRIAL_MODEL
        : modelStudy
          ? "volcengine-coding-plan/deepseek-v4.1-flash-economy"
          : "openai/gpt-6-luna",
  });
id = t.id;
const save = () =>
  fs.writeFileSync(
    root + "/audit.json",
    JSON.stringify(
      { ...meta, id: t.id, blocked, state: t.state, error: t.error },
      null,
      2,
    ),
  );
save();
console.log(key, arm, t.id, t.left);
while (active(t)) {
  if (t.closing) break;
  if (remaining(t) < 250) {
    app.action(t, { action: "pause" });
    break;
  }
  await sleep(100);
}
app.shutdown();
const p = join(root, t.id, "pi.jsonl");
meta.users = fs.existsSync(p)
  ? read(p)
      .trim()
      .split("\n")
      .slice(n)
      .map(JSON.parse)
      .filter((x) => x.message?.role === "user").length
  : null;
save();
console.log(key, arm, t.state, t.error, t.reports.length, meta.users);
