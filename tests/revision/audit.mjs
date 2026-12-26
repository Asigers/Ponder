import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const root = ".ponder-eval/revision/",
  out = "docs/acceptance/revision/";
const read = (f) => JSON.parse(fs.readFileSync(f));
const lines = (f) =>
  fs.readFileSync(f, "utf8").trim().split("\n").map(JSON.parse);
const hash = (s) => createHash("sha256").update(s).digest("hex");
const rows = [],
  archive = [],
  sessions = new Set(),
  decode = process.argv.includes("--reveal");
fs.mkdirSync(out, { recursive: true });
const keyFile = root + "blind.json";
const ids = fs.existsSync(keyFile) ? read(keyFile) : {};
for (const arm of "ABCDE")
  for (const rep of [1, 2]) {
    const tag = arm + rep;
    const cases = [
      "prior",
      ...("AE".includes(arm) && rep === 1
        ? ["plants", "fertility", "orbit"]
        : []),
    ];
    for (const key of cases) {
      const prior = key === "prior",
        folder = root + "runs/" + tag + "/" + key + "/new/";
      if (!fs.existsSync(folder + "audit.json")) continue;
      const a = read(folder + "audit.json"),
        dir = folder + a.id + "/";
      if (a.users === undefined) continue;
      const t = read(dir + "task.json"),
        entries = lines(dir + "pi.jsonl");
      const session = entries[0].id;
      assert(!sessions.has(session));
      sessions.add(session);
      const selected = entries
        .slice(a.n || 0)
        .map((e) => e.message)
        .filter(Boolean);
      const assistant = selected.filter((m) => m.role === "assistant");
      assert.equal(a.users, prior ? 0 : 1);
      assert.equal(t.inputs.length, 0);
      const trace = lines(dir + "wire.jsonl");
      const packets = trace
        .filter((e) => e.event === "sent")
        .map((s, i) => {
          const response = trace.find(
            (x) => x.event === "response" && x.id === s.id,
          );
          assert(s.paired);
          const m = assistant[i];
          if (prior) {
            const markers = s.evidence.at(-1).markers;
            for (const marker of ["1503247", "639247", "0.294853", "C16"])
              assert(markers.includes(marker), tag + marker);
            assert.equal(markers.includes("语义绑定"), "DE".includes(arm));
            assert.equal(markers.includes("支持变动"), "CE".includes(arm));
            assert.equal(s.compacted > 0, "BE".includes(arm));
          }
          const { roles, ...rest } = s;
          return {
            ...rest,
            status: response?.status,
            input: m?.usage?.input,
            cache: m?.usage?.cacheRead,
            stop: m?.stopReason,
          };
        });
      assert(packets.length);
      if (prior) assert.equal(assistant.length, packets.length);
      const label = prior
        ? tag
        : (ids[tag + key] ??= randomBytes(4).toString("hex"));
      const answer = t.reports[0]?.original;
      fs.writeFileSync(
        out + label + ".md",
        "# " +
          label +
          "\n\n" +
          t.question +
          "\n\n" +
          (answer || "无首轮正文") +
          "\n",
      );
      const row = {
        label,
        tag,
        key,
        session,
        users: a.users,
        model: t.selection,
        leaf: a.leaf,
        task: a.task,
        prefix: a.prefix,
        workspace: a.workspace,
        state: t.state,
        issues: t.issues,
        tokens: t.tokens,
        blocked: a.blocked,
        first: t.history[prior ? 1 : 0]?.answer,
        report: !!answer,
        answerHash: answer && hash(answer),
        requests: packets.length,
        responses: packets.filter((p) => p.status === 200).length,
        steps: assistant.length,
        tools: selected
          .filter((m) => m.role === "toolResult")
          .map((m) => m.toolName),
        projection: packets[0].compacted,
        firstInput: packets[0].input + packets[0].cache,
      };
      rows.push(row);
      archive.push({ label, packets });
    }
  }
fs.writeFileSync(keyFile, JSON.stringify(ids), { mode: 0o600 });
const prior = rows.filter((r) => r.key === "prior");
assert.equal(prior.length, 10);
for (const k of ["task", "prefix", "workspace", "leaf", "model"])
  assert.equal(new Set(prior.map((r) => r[k])).size, 1);
console.log(
  prior.map((r) => [
    r.tag,
    r.requests,
    r.responses,
    r.firstInput,
    r.projection,
    r.state,
  ]),
);
console.log("anonymous cases", rows.length - prior.length);
if (decode) {
  assert.equal(rows.length, 16);
  for (const [name, body] of Object.entries({ audit: rows, wire: archive }))
    fs.writeFileSync(
      out + name + ".json",
      JSON.stringify(body, null, 2) + "\n",
    );
  console.log(
    "requests",
    rows.reduce((a, r) => a + r.requests, 0),
    "200",
    rows.reduce((a, r) => a + r.responses, 0),
  );
}
