import { test } from "node:test";
import assert from "node:assert/strict";
import { arithmetic } from "../server/arithmetic.js";
test("数字命中仍须复算等式，支持括号、百分比与四舍五入", () => {
  assert.deepEqual(
    arithmetic("| 24−12−12+7×(42−12)=**222** |\n| 24−12−12+7×(24−12)=96 |").map(
      (x) => x.computed,
    ),
    [210, 84],
  );
  assert.deepEqual(
    arithmetic("4/7=57.14%， 2×（24−12）+8×（30−12）=168；40×10%=4。"),
    [],
  );
  assert.equal(arithmetic("成本=120 + 3 × 40 = 220")[0].computed, 240);
  assert.deepEqual(
    arithmetic("p=96+126p，1,000+1=1,001；a²=4；3×未知=4。"),
    [],
  );
});

test("TeX 千分位保持整数完整，错误总额仍会被识别", () => {
  assert.deepEqual(
    arithmetic("650×10+350×20=13{,}500；13{,}500÷1{,}000=13.5"),
    [],
  );
  assert.equal(arithmetic("650×10+350×20=13{,}501")[0].computed, 13500);
});
