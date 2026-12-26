import fs from "node:fs";
import { resolve, join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
const [folder, arm, key] = process.argv.slice(2);
assert(["control", "new"].includes(arm));
// Avoid running multiple pairs of historical background + foreground sessions
// simultaneously. Admission happens before either session clock starts.
if (key === "61") {
  const lock = join(dirname(folder), "background.lock");
  while (true) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      await sleep(2000);
    }
  }
  process.once("exit", () => fs.rmSync(lock, { force: true }));
}
// Limit concurrent provider sessions without changing a task's effective budget.
const slots = key === "61" ? 2 : 1;
const held = [];
// Give already queued forks a chance to claim the next free slot.
if(slots===1) await sleep(4500);
while (held.length < slots) {
  for (let i = 0; i < 5 && held.length < slots; i++) {
    const f = join(dirname(folder), "worker-" + i + ".lock");
    try {
      fs.writeFileSync(f, String(process.pid), { flag: "wx" });
      held.push(f);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  if (held.length < slots) await sleep(2000);
}
process.once("exit", () => held.forEach((f) => fs.rmSync(f, { force: true })));
const base = resolve(folder, key),
  root = join(base, arm),
  bin = resolve("tests/timing/pi.mjs");
const histories = {
    61: "6e8dbf08",
    93: "e5ef3405",
    102: "df3f128b",
    117: "9c03caf7",
    119: "9d2cbeca",
  },
  questions = JSON.parse(fs.readFileSync("tests/decisions/questions.json"));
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
  const src = ".ponder/761967d0-e8df-4143-aa54-5149e3697f1c",
    orig = json(src + "/task.json"),
    child = orig.children[0],
    idx = +key,
    main = read(src + "/pi.jsonl")
      .trim()
      .split("\n")
      .map(JSON.parse);
  id = orig.id;
  n = idx + 1;
  const entry = main[idx],
    leaf = entry.id;
  assert.equal(leaf, histories[key]);
  const receipt = Date.parse(entry.timestamp),
    observation = orig.observations.find((o) => o.time >= receipt);
  assert(observation.time - receipt < 50);
  const cut = observation.time - 1;
  const restore = (source, isMain) => {
    const t = json(source + "/task.json"),
      dir = join(root, t.id),
      work = join(dir, "work");
    for (const k of [
      "sources",
      "calculations",
      "notes",
      "findings",
      "calc",
      "cases",
      "datasets",
      "experiments",
      "hypotheses",
    ])
      fs.mkdirSync(join(work, k), { recursive: true });
    const lines = read(source + "/pi.jsonl")
      .trim()
      .split("\n");
    const prefix = lines.slice(
      0,
      isMain
        ? n
        : lines.filter((l) => Date.parse(JSON.parse(l).timestamp) <= receipt)
            .length,
    );
    const last = JSON.parse(prefix.at(-1));
    assert.equal(last.message.role, "toolResult");
    const file = join(base, t.id + ".jsonl"),
      raw = prefix.join("\n") + "\n";
    fs.writeFileSync(file, raw);
    const fork = SessionManager.forkFrom(file, work, dir);
    assert.equal(fork.getLeafId(), last.id);
    fs.renameSync(fork.getSessionFile(), dir + "/pi.jsonl");
    assert.deepEqual(
      read(dir + "/pi.jsonl")
        .trim()
        .split("\n")
        .slice(1)
        .map(JSON.parse),
      prefix.slice(1).map(JSON.parse),
    );
    for (const k of [
      "history",
      "events",
      "nodes",
      "library",
      "sources",
      "claims",
      "predictions",
      "calculations",
      "observations",
    ])
      t[k] = t[k].filter((x) => x.time <= cut);
    if (isMain && idx === 61) {
      t.library = t.library.slice(0, observation.counts.原件数);
      t.events = t.events.slice(
        0,
        t.events.findIndex(
          (e) => e.time === receipt && e.title === "compute_bash 完成",
        ) + 1,
      );
      assert.equal(t.events.length, 58);
      assert.deepEqual(
        t.calculations
          .at(-1)
          .inputs.map((a) => a.name)
          .sort(),
        t.library
          .flatMap((l) => [l.file, l.path, l.path.replace(/\.txt$/, ".json")])
          .sort(),
      );
    }
    const h = t.history[0];
    if (h)
      for (const x of h.delta.nodes)
        Object.assign(
          t.nodes.find((v) => v.id === x.id),
          x,
        );
    Object.assign(t, {
      answer: h?.answer || "",
      open: h?.open || "",
      stop: h?.delta.stop || "",
      report: "",
      reports: [],
      left: t.total - (cut - t.created),
      started: null,
      state: "暂停",
      closing: false,
      updated: cut,
      issues: [],
      error: "",
      quota: false,
      stale: [],
      calculationErrors: [],
      operation: "",
      preview: "",
      tokens: 0,
    });
    const copy = (f) => {
      fs.mkdirSync(dirname(join(dir, f)), { recursive: true });
      fs.copyFileSync(join(source, f), join(dir, f));
    };
    if (isMain && idx !== 61) {
      const d = join(".ponder", child);
      assert(json(d + "/task.json").updated <= cut);
      fs.cpSync(d, join(root, child), { recursive: true });
      copy("work/notes/" + child + ".md");
    }
    for (const l of t.library) {
      for (const f of [l.file, l.path, l.path.replace(/\.txt$/, ".json")])
        copy("work/" + f);
      assert.equal(sha(fs.readFileSync(join(work, l.file))), l.hash);
    }
    for (const c of t.calculations) {
      copy("work/calculations/" + c.id + ".json");
      for (const a of c.inputs) {
        copy("inputs/" + a.hash);
        assert.equal(sha(fs.readFileSync(join(work, a.name))), a.hash);
      }
    }
    if (h) {
      const a = main[118].message.content.find(
        (x) => x.name === "write",
      ).arguments;
      assert.equal(JSON.parse(a.content).answer, h.answer);
      fs.writeFileSync(join(work, a.path), a.content);
    }
    if (isMain)
      assert.deepEqual(
        [
          t.library.length,
          t.calculations.length,
          t.claims.length,
          t.history.length,
        ],
        [
          observation.counts.原件数,
          observation.counts.实验,
          observation.counts.判断,
          +(idx === 119),
        ],
      );
    fs.writeFileSync(dir + "/task.json", JSON.stringify(t));
    const files = fs
      .readdirSync(work, { recursive: true })
      .sort()
      .filter((f) => fs.statSync(join(work, f)).isFile())
      .map((f) => [f, sha(fs.readFileSync(join(work, f)))]);
    fs.writeFileSync(join(base, t.id + ".files"), JSON.stringify(files));
    return {
      session: fork.getSessionId(),
      leaf: last.id,
      cut,
      receipt,
      prefix: sha(raw),
      task: sha(JSON.stringify(t)),
      workspace: sha(JSON.stringify(files)),
      files: files.length,
      library: t.library.length,
      calcs: t.calculations.length,
      claims: t.claims.length,
      left: t.left,
    };
  };
  Object.assign(meta, restore(src, true), { n });
  if (idx === 61) meta.child = restore(join(".ponder", child), false);
  else meta.completedChild = sha(read(join(root, child, "task.json")));
} else assert(questions[key]);
process.chdir(resolve(".ponder-eval/decisions/" + process.env.VERSION));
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
    const native =
        n &&
        (args[0] === join(root, id, "work") ||
          (meta.child &&
            args[0] === join(root, app.tasks.get(id).children[0], "work"))),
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
  // At K2 two Pi sessions were executing concurrently. The UI only resumes
  // a parent, and serializes child-before-parent. In this isolated harness
  // route the original child's resume directly. Keep host in all engine calls.
  if (meta.child) {
    const c = app.tasks.get(t.children[0]);
    c.left = t.left;
    let first = true;
    app.action(
      new Proxy(c, {
        get(t, k) {
          if (k === "host" && first) {
            first = false;
            return undefined;
          }
          return t[k];
        },
      }),
      { action: "resume" },
    );
  }
  app.action(t, { action: "resume", selection: process.env.TRIAL_MODEL });
} else
  t = app.create({
    question: questions[key],
    minutes: 60,
    parallel: false,
    offline: false,
    selection: process.env.TRIAL_MODEL,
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
