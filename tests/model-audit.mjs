import fs from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
const read = (f) => fs.readFileSync(f, "utf8"),
  json = (f) => JSON.parse(read(f)),
  sha = (b) => createHash("sha256").update(b).digest("hex");
const lines = (f) => read(f).trim().split("\n").map(JSON.parse);
const out = "docs/acceptance/models",
  base = ".ponder-eval",
  masked = join(base, "masked");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(masked, { recursive: true });
const reveal = process.argv.includes("--reveal"),
  all = [];
for (const [file, hash] of Object.entries(json("tests/model-lock.json")))
  assert.equal(
    sha(
      fs.readFileSync(
        file.startsWith("tests/") ? file : join(base, "model-control", file),
      ),
    ),
    hash,
  );
for (const file of ["server/autonomous.md", "docs/requirements.md"])
  assert.equal(read(file), read(join(base, "model-control", file)));
for (const [run, keys] of Object.entries({
  models1: ["prior", "wealth", "admission", "ocean", "orbit"],
  models2: ["wealth"],
})) {
  for (const key of keys) {
    const dir = join(base, run, key),
      pair = [];
    for (const arm of ["new", "control"]) {
      const path = join(dir, arm),
        a = json(join(path, "audit.json")),
        d = join(path, a.id),
        t = json(join(d, "task.json"));
      if (a.users === undefined) continue;
      const e = lines(join(d, "pi.jsonl")),
        start = a.n || 0;
      const newer = e.slice(start);
      const users = e.filter((x) => x.message?.role === "user");
      assert.equal(t.inputs.length, 0);
      a.delegatedResults = users.slice(1).map((e) => {
        const s = e.message.content[0].text;
        const id =
          /^独立会话结果（不属于用户干预，作为待核材料） ([a-f0-9-]{36})/.exec(
            s,
          )?.[1];
        assert(t.children.includes(id));
        const c = json(join(path, id, "task.json"));
        assert(c.requestId && c.host === t.id && s.includes(c.report));
        return id;
      });
      assert.equal(a.users - a.delegatedResults.length, start ? 0 : 1);
      if (start) assert.equal(a.users, 0);
      assert.equal(
        newer.filter((x) => x.message?.role === "user").length,
        a.users,
      );
      if (start) {
        const prefix = read(join(dir, "prefix.jsonl"));
        assert.equal(sha(prefix), a.prefix);
        assert.equal(
          read(join(a.source, "pi.jsonl"))
            .split("\n")
            .slice(0, start)
            .join("\n") + "\n",
          prefix,
        );
        assert.deepEqual(
          e.slice(1, start),
          lines(join(dir, "prefix.jsonl")).slice(1),
        );
        a.native = json(join(d, "native.json"));
        assert.equal(a.native.leaf, a.leaf);
        assert.equal(
          a.native.thinking,
          e.slice(0, start).findLast((x) => x.type === "thinking_level_change")
            .thinkingLevel,
        );
      } else assert.equal(t.question, json("tests/model-blind.json")[key]);
      const responses = newer
        .filter((x) => x.message?.role === "assistant")
        .map((x) => x.message);
      assert(
        responses.every((m) => m.provider + "/" + m.model === t.selection),
      );
      const report = t.reports[0]?.original;
      if (report) {
        assert.equal(t.reports.length, 1);
        assert.equal(responses.at(-1).stopReason, "stop");
      }
      const child = t.children
        .map((id) => json(join(path, id, "task.json")))
        .filter((x) => x.created >= Date.parse(e[0].timestamp) - 5000);
      const maskedFile = join(path, "mask.txt");
      if (!fs.existsSync(maskedFile))
        fs.writeFileSync(maskedFile, randomUUID().slice(0, 8));
      const label = read(maskedFile);
      const folder = reveal ? out : masked;
      if (report) fs.writeFileSync(join(folder, label + ".md"), report + "\n");
      const row = {
        run,
        ...a,
        label,
        question: t.question,
        model: t.selection,
        inputHash: sha(JSON.stringify(users[0].message.content)),
        report: report ? label + ".md" : null,
        hash: report && sha(report + "\n"),
        state: a.state,
        issues: t.issues,
        tokens: t.tokens || 0,
        child: child.map((c) => ({
          state: c.state,
          role: c.role,
          model: c.selection,
          tokens: c.tokens || 0,
          calculations: c.calculations.length,
        })),
        tools: newer
          .filter((x) => x.message?.role === "toolResult")
          .map((x) => [x.message.toolName, !!x.message.isError]),
        sources: t.library.map((x) => x.url),
        answers: t.history.map((h) => h.answer),
        modelObservations: t.modelObservations?.length || 0,
        diagnostics: t.stress?.map((s) => [s.id, s.runs.length, s.note]),
        changes:
          key === "prior"
            ? t.claims
                .filter((c) => ["C4", "C11", "C16"].includes(c.id))
                .map((c) => [c.id, c.text])
            : undefined,
      };
      if (key === "prior" && arm === "new")
        row.K4 = t.stress
          ?.find((s) => s.id === "K4")
          ?.runs.map((r) => [r.values, r.sample?.at(-1)]);
      pair.push(row);
      all.push(row);
    }
    if (pair.length === 2) {
      for (const k of [
        "prefix",
        "workspace",
        "task",
        "left",
        "files",
        "native",
        "model",
        "question",
        "inputHash",
      ])
        assert.deepEqual(pair[0][k], pair[1][k], key + " " + k);
    }
  }
}
if (reveal) {
  assert.equal(all.length, 12);
  fs.writeFileSync(
    join(out, "audit.json"),
    JSON.stringify(all, null, 2) + "\n",
  );
  for (const r of all)
    console.log(
      r.run,
      r.key,
      r.arm,
      r.label,
      r.state,
      r.tokens,
      r.child.map((c) => c.tokens),
      r.answers.length,
      r.modelObservations,
    );
} else console.log("completed", all.length, "of 12");
