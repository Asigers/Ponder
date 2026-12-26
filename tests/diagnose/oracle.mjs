import assert from "node:assert/strict";
import fs from "node:fs";
function near(x, y) {
  assert(Math.abs(x - y) < 1e-8, x + " != " + y);
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const group = (m) => [
  ...Array(2).fill((80 * m) / 2),
  ...Array(14).fill((20 * m) / 14),
  ...Array(84).fill(0),
];
const pool = [...group(360), ...group(1080)].sort((x, y) => y - x);
near(mean(pool), 720);
near(pool.filter((x) => x > 0).length / pool.length, 0.16);
near((0.02 * mean(pool.slice(0, 4))) / mean(pool), 0.8);
const wealth = (m) => 20.7 + 0.12 * m,
  lo = wealth(360),
  hi = wealth(1080);
near(lo, 63.9);
near(hi, 150.3);
near(wealth(720), 107.1);
near((89.4 - 20.7) / 0.12, 572.5);
const q = (89.4 - lo) / (hi - lo);
near(wealth(q * 1080 + (1 - q) * 360), 89.4);
assert(
  wealth(0.2 * 1080 + 0.8 * 360) < 89.4 &&
    wealth(0.5 * 1080 + 0.5 * 360) > 89.4,
);
for (const east of [40, 80]) near(mean([east, 120 - east]), 60);
assert(40 < 50 && 80 > 50 && 55 > 50);
const file = fs
  .globSync(".ponder-eval/diagnose/N-car*/*/work/sources/*.txt")
  .find((f) =>
    fs
      .readFileSync(f, "utf8")
      .startsWith("rownames,mpg,cyl,disp,hp,drat,wt,qsec,vs,am,gear,carb"),
  );
assert(file, "mtcars source missing");
const data = fs
  .readFileSync(file, "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((s) => s.split(","));
const mpg = (am) => data.filter((r) => +r[9] === am).map((r) => +r[1]);
assert.equal(mpg(0).length, 19);
assert.equal(mpg(1).length, 13);
const diff = mean(mpg(1)) - mean(mpg(0));
near(diff, 7.244939271);
console.log({ lo, hi, q, diff });
// Integrate over true anomaly. Scale out the common luminosity, cross section and angular momentum.
for (const start of [0.2, 1.4, 2.9]) {
  let E = 0;
  const step = Math.PI / 20000;
  for (let i = 0; i < 10000; i++) {
    const r = 1 / (1 + 0.0167 * Math.cos(start + i * step)),
      dt = r * r * step;
    E += dt / (r * r);
  }
  near(E, Math.PI / 2);
}
