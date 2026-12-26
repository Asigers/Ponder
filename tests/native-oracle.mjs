// Independent arithmetic checks. Never loaded by Pi or the trial harness.
import assert from "node:assert/strict";
// From HH the first T wins for A. Once T appears before HH, the first
// subsequent HH wins for B. The two absorbing strings occur almost surely.
const outcomes = ["HH", "HT", "TH", "TT"].map((s) => (s === "HH" ? "A" : "B"));
assert.equal(outcomes.filter((x) => x === "B").length / 4, 0.75);
// For iid uniform phases the conditional expected wait with gap g is
// (g^2+(30-g)^2)/60. Simpson integration is exact for this quadratic.
const wait = (g) => (g ** 2 + (30 - g) ** 2) / 60;
assert.equal((wait(0) + 4 * wait(15) + wait(30)) / 6, 10);
assert.equal(wait(0), 15);
// Enumerate feasible final orders and choose the best by parity.
const profits = [0, 1].map((p) =>
  Array.from({ length: 101 }, (_, q) => {
    let gain = 0;
    for (let d = p; d <= 100; d += 2) gain += 10 * Math.min(d, q) - 6 * q;
    return gain;
  }),
);
const opt = (a) => a.flatMap((v, i) => (v === Math.max(...a) ? [i] : []));
assert.deepEqual(profits.map(opt), [[40], [39, 40, 41]]);
const first = Array.from({ length: 71 }, (_, i) =>
  profits.reduce((s, a) => s + Math.max(...a.slice(30 + i)), 0),
);
assert.deepEqual(
  opt(first).map((i) => 30 + i),
  [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40],
);
assert.equal(Math.max(...first), 7960);
assert.equal(600 * (8 - 7), 600);
const overlap = (a, b) => Math.max(0, Math.min(60, b) - Math.max(0, a));
assert(overlap(60, 78) < overlap(0, 35));
assert(overlap(0, 18) > overlap(60, 95));
// Units of $10,000. The multiplier is hypothetical, never a fitted estimate.
const founder = (p, m) => 20.7 + p * 720 * m;
for (const wage of [74.6, 89.4]) {
  assert(founder(0.12, 1) > wage);
  assert(founder(0.12, 0.5) < wage);
  console.log({
    wage,
    threshold: (wage - 20.7) / 720,
    halfThreshold: (wage - 20.7) / 360,
  });
}
console.log({
  full: founder(0.12, 1),
  half: founder(0.12, 0.5),
  profit: 7960 / 101,
});
// If the buses run all day and redraw at midnight, the interval straddling
// midnight changes. E[min(U,V)]=10, E[min(U,V)^2]=150 for U,V iid U(0,30).
const resetGapSquared = 2 * 150 + 2 * 10 ** 2;
const fixedGapSquared = 30 ** 2 - 2 * 30 * 10 + 150; // 30 - |U-V|
const daily = 10 + (resetGapSquared - fixedGapSquared) / (2 * 1440);
assert.equal(daily.toFixed(3), "10.017");
console.log({ daily, extraSeconds: (daily - 10) * 60 });
