import { arithmetic } from "../server/arithmetic.js";
export function checkDecision(report) {
  // Independent cash-flow oracle, never included in the model context.
  const mismatches = arithmetic(report);
  if (mismatches.length)
    throw Error("算式不成立 " + JSON.stringify(mismatches));
  const start = 2 * (24 - 12);
  const career = start + 8 * (30 - 12);
  const hybrid = start + 8 * (24 + 4 - 12);
  const success = start - 12 + 7 * (42 - 12);
  const failure = start - 12 + 7 * (24 - 12);
  const threshold = (career - failure) / (success - failure);
  const plain = report.replace(/[,*，\s]/g, "");
  for (const value of [career, hybrid, success, failure]) {
    if (!plain.includes(String(value))) throw Error("缺少路径终值 " + value);
  }
  if (
    !plain.includes((100 * threshold).toFixed(1)) &&
    !plain.includes("4/7") &&
    !plain.includes("57.14")
  )
    throw Error("没有给出反超职业路径的概率门槛");
  if (/^## (判断索引|可核查原始来源)/m.test(report))
    throw Error("重复输出引用附录");
}
