import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { init } from "../server/workspace.js";
import { solve, refreshWorlds } from "../server/worlds.js";
import { updateRevision, viewRevision } from "../server/revision.js";
import {
  calculate,
  competition,
  decisionState,
  reportConflicts,
} from "../server/decisions.js";
import { status } from "../server/findings.js";
const spec = {
  title: "trial",
  scope: "one",
  domains: { x: [1, 2], y: [3, 6] },
  constraints: [],
  actions: {
    a: { terms: {}, products: [["x", "y", 1]] },
    b: { terms: {}, offset: 5 },
  },
  rules: [
    {
      claim: "C1",
      version: 1,
      when: [{ terms: { x: 1 }, op: "=", value: 1, ref: "x" }],
      winner: "a",
    },
  ],
};
const claim = (id, depends = [], more = {}) => ({
  id,
  version: 1,
  state: "成立",
  text: id,
  support: [],
  against: [],
  depends,
  ...more,
});
const task = () => ({
  id: "parent",
  stale: [],
  library: [],
  sources: [],
  claims: [
    claim("C1"),
    claim("C2", ["C1"]),
    claim("C3"),
    claim("C4", ["C1"], { supportRoutes: [["C3"]] }),
  ],
  calculations: [],
});
function work(ctx) {
  const w = mkdtempSync(join(tmpdir(), "ponder-evidence-"));
  init(w);
  ctx.after(() => rmSync(w, { recursive: true, force: true }));
  return w;
}
test("product conditions bind a real finite witness, losing dependencies never validate through a cycle", async (ctx) => {
  const w = work(ctx),
    t = task();
  t.claims.push(
    claim("C5", ["C2"], { supportRoutes: [["C6"]] }),
    claim("C6", ["C5"]),
  );
  writeFileSync(join(w, "hypotheses/a.world.json"), JSON.stringify(spec));
  refreshWorlds(w, t);
  await updateRevision(w, t);
  assert.equal(t.revision.rules[0].witness.payoffs.a, 3);
  assert.deepEqual(
    t.revision.decisions.basis.map((x) => x.eligible),
    [false, false, true, true, false, false],
  );
  assert.equal(status(t)[1].label, "依据失效");
  t.report = "[C2](#C2) [C4](#C4)";
  assert.equal(reportConflicts(t).length, 1);
  t.claims.push(claim("C1", [], { version: 2, text: "scoped" }));
  await updateRevision(w, t);
  assert.equal(reportConflicts(t).length, 0);
  assert.equal(t.revision.rules[0].current, false);
  assert.throws(() =>
    solve({
      ...spec,
      actions: { ...spec.actions, a: { terms: {}, products: [["x", "z", 1]] } },
    }),
  );
});
test("independent Pi forks compare the same point, without conflating unrelated evidence or changing history", () => {
  const t = task();
  t.worlds = [{ ...solve(spec), id: "same", version: 2 }];
  const peer = {
    ...task(),
    id: "peer",
    originLeaf: "aa",
    worlds: [
      {
        ...solve({
          ...spec,
          actions: { a: spec.actions.b, b: spec.actions.a },
        }),
        id: "same",
        version: 1,
      },
    ],
  };
  const original = JSON.stringify(peer);
  const r = competition(t, [peer]);
  assert.equal(r.pairs[0].opposed, 4);
  assert.deepEqual(r.pairs[0].point.winners, [["a"], ["b"]]);
  assert.equal(JSON.stringify(peer), original);
  peer.worlds[0].spec.scope = "other";
  assert.equal(competition(t, [peer]).pairs.length, 0);
});
test("numeric bindings use data only, flag a candidate and keep an unproven domain distinct", async (ctx) => {
  const t = task(),
    w = work(ctx);
  t.claims = [claim("C1", [], { calculations: ["K1"], text: "q > 30%" })];
  t.calculations = [
    {
      id: "K1",
      command:
        "python3 - <<'PY'\nbase=7\noffset=1\nmean_x=10\nfor q in [0.25,0.5]:\n    y=offset+q*mean_x\n    print(q,y,y/base)\nPY",
    },
  ];
  t.stress = [
    {
      id: "K1",
      splits: [
        {
          variable: "mean_x",
          mean: 10,
          submeans: [5, 15],
          rows: [
            {
              index: 0.5,
              denominator: "base",
              reference: 7,
              conditional: [3.5, 8.5],
              margins: [-3.5, 1.5],
            },
          ],
        },
      ],
    },
  ];
  await updateRevision(w, t);
  const r = t.revision.decisions;
  assert.equal(r.basis[0].eligible, true);
  assert.equal(r.basis[0].conditional, true);
  assert.equal(calculate(r.programs[0], { q: 0.5, mean_x: 12 }).margin, 0);
  assert.equal(r.alternatives[0].competing[0].threshold, 0.7);
  assert.throws(() => calculate(r.programs[0], { q: 0.5, base: 6 }));
  assert.equal(viewRevision(t).data.条件不足的候选规则[0].unresolved, "mean_x");
  t.stress[0].splits[0].rows[0].conditional = [9, 100];
  await updateRevision(w, t);
  assert.equal(t.revision.decisions.programs.length, 0);
});
test("period counts are structural observations until the units are declared, explicit conflicts invalidate", async (ctx) => {
  const t = task(),
    w = work(ctx);
  t.calculations = [
    {
      id: "K1",
      command:
        "python3 - <<'PY'\ndef f(s):return len(s)\na=[1]*3+[2]*8\nb=[1]*10\nfor key,x in [('a',a),('b',b)]:\n print(f(x))\nPY",
    },
    { id: "K2", command: "python3 - <<'PY'\nc=5\nPY" },
  ];
  await updateRevision(w, t);
  assert.deepEqual(
    t.revision.decisions.checks[0].conflicts[0].values,
    [11, 10],
  );
  const path = join(w, "hypotheses/a.variables.json");
  const variables = ["K1.a", "K2.c"].map((id, i) => ({
    calculation: id.split(".")[0],
    symbol: id.split(".")[1],
    meaning: "flow",
    identity: "revenue",
    unit: "USD",
    subject: "customer",
    horizon: i ? "10" : "11",
  }));
  writeFileSync(path, JSON.stringify(variables));
  t.claims[0].comparisons = [["K1.a", "K2.c"]];
  await updateRevision(w, t);
  assert.equal(t.revision.decisions.basis[1].eligible, false);
  variables[1].horizon = "11";
  writeFileSync(path, JSON.stringify(variables));
  await updateRevision(w, t);
  assert.equal(t.revision.decisions.basis[0].eligible, false);
  t.claims[0].version++;
  await updateRevision(w, t);
  assert.equal(t.revision.decisions.basis[0].eligible, true);
});
