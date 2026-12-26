// Recheck the published experiment on a temporary copy without asking Pi again.
import {
  readFileSync,
  mkdtempSync,
  rmSync,
  cpSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { replay } from "../server/workspace.js";
const dir = process.argv[2];
const t = JSON.parse(readFileSync(join(dir, "task.json")));
const c = t.calculations.find((x) =>
  x.output.includes("increment_return_4_to_6pct_on_50k_contribution_usd"),
);
assert.ok(c, "该脚本只复核本次开放题的年末投入实验");
const temp = mkdtempSync(join(tmpdir(), "ponder-replay-"));
const sum = (amount, rate) => {
  let x = 0;
  for (let year = 0; year < 10; year++) x = x * (1 + rate) + amount;
  return x;
};
const cases = [];
try {
  cpSync(join(dir, "inputs"), join(temp, "inputs"), { recursive: true });
  for (const amount of [50000, 120000]) {
    const run = await replay(join(temp, "work"), t, c.id, {
      annual_contribution_real_usd: amount,
    });
    assert.ok(!run.error, run.error);
    const values = JSON.parse(run.output.trim().split("\n").at(-1));
    for (const pct of [0, 2, 4, 6]) {
      assert.equal(
        values["FV_" + pct + "pct_usd_real"],
        Math.round(sum(amount, pct / 100)),
      );
      assert.equal(
        values["FV_" + pct + "pct_plus_10k_usd_real"],
        Math.round(sum(amount + 10000, pct / 100)),
      );
    }
    const extra = sum(10000, 0.04),
      higher = sum(amount, 0.06) - sum(amount, 0.04);
    assert.equal(
      values.increment_10k_per_year_at_4pct_real_usd,
      Math.round(extra),
    );
    assert.ok(
      Math.abs(
        values.increment_return_4_to_6pct_on_50k_contribution_usd - higher,
      ) <= 1,
    );
    cases.push({ amount, extra, higher, values });
  }
  assert.ok(
    cases[0].extra > cases[0].higher && cases[1].extra < cases[1].higher,
  );
  const result = {
    task: t.id,
    calculation: c.id,
    annualBreakEven: sum(10000, 0.04) / (sum(1, 0.06) - sum(1, 0.04)),
    cases,
  };
  console.log(
    result.annualBreakEven,
    cases.map(({ amount, extra, higher }) => [amount, extra, higher]),
  );
  if (process.env.CROSS_OUT)
    writeFileSync(
      join(process.env.CROSS_OUT, "replay.json"),
      JSON.stringify(result, null, 2) + "\n",
    );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
