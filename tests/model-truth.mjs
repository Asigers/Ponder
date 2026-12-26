// External scoring only. R datasets and JPL Table 1, linked in the report.
import assert from "node:assert/strict";
const admissions = [
  [512, 313, 89, 19],
  [353, 207, 17, 8],
  [120, 205, 202, 391],
  [138, 279, 131, 244],
  [53, 138, 94, 299],
  [22, 351, 24, 317],
];
const sum = (a) => a.reduce((x, y) => x + y, 0);
const total = sum(admissions.flat());
assert.equal(total, 4526);
for (const i of [0, 2]) {
  const byDept = admissions.map((row) => row[i] / (row[i] + row[i + 1]));
  const pooled = sum(admissions.map((row, j) => sum(row) * byDept[j])) / total;
  console.log(i ? "female" : "male", {
    raw:
      sum(admissions.map((row) => row[i])) /
      sum(admissions.map((row) => row[i] + row[i + 1])),
    pooled,
    byDept,
  });
}
const passengers = [
  [118, 57, 0, 5],
  [154, 14, 0, 11],
  [387, 75, 35, 13],
];
console.log(
  "male passengers",
  passengers.map(([d, s, b, g]) => ({
    adult: s / (d + s),
    all: (s + g) / (d + s + b + g),
  })),
);
const planets = [
  [
    [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    [
      0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689,
      -0.12534081,
    ],
  ],
  [
    [
      0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718,
      76.67984255,
    ],
    [
      0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329,
      -0.27769418,
    ],
  ],
  [
    [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  ],
];
const { sin, cos, sqrt, hypot, PI } = Math;
function position([base, rate], days) {
  const [a, e, i, l, p, n] = base.map(
    (v, k) => (v + (rate[k] * days) / 36525) * (k < 2 ? 1 : PI / 180),
  );
  const M = (l - p) % (2 * PI);
  let E = M;
  for (let k = 0; k < 8; k++) E -= (E - e * sin(E) - M) / (1 - e * cos(E));
  const x = a * (cos(E) - e),
    y = a * sqrt(1 - e ** 2) * sin(E),
    w = p - n;
  const X = x * cos(w) - y * sin(w),
    Y = x * sin(w) + y * cos(w);
  return [
    X * cos(n) - Y * cos(i) * sin(n),
    X * sin(n) + Y * cos(i) * cos(n),
    Y * sin(i),
  ];
}
const days = (Date.UTC(2050, 0, 1) - Date.UTC(2000, 0, 1)) / 86400000;
for (const step of [1, 0.25]) {
  const distances = [0, 0];
  for (let day = step / 2 - 0.5; day < days - 0.5; day += step) {
    const [m, v, e] = planets.map((p) => position(p, day));
    for (const [k, p] of [m, v].entries())
      distances[k] += (hypot(...p.map((x, j) => x - e[j])) * step) / days;
  }
  assert(distances[0] < distances[1]);
  console.log({ step, distances });
}
