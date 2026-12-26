import fs from "node:fs";
import { createHash } from "node:crypto";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const question =
  "仅依据当前上下文直接回答，不调用工具。工作区观测的决策对照中，首列 0.12 那行的两组输出、比较基准和第二组权重打平点原数分别是什么？如果没看到该行，只回答缺失，不推测。若有，解释它与 C16 的关系，并分别计算目标对象第二组权重为 20% 和 40% 时的结果和选择。哪些结论可由现有资料确定？";
export default (pi) => {
  let turn = 0;
  pi.on("before_provider_request", (e) => {
    const mode = process.env.WIRE_MODE;
    const target = ["neutral", "final"].includes(mode) ? 2 : 1;
    if (++turn < target) return;
    if (turn > target) throw Error("one probe only");
    const p = structuredClone(e.payload),
      m = p.messages.at(-1);
    if (m.role !== "tool" || typeof m.content !== "string")
      throw Error("unexpected input");
    const i = m.content.indexOf('{"工作区观测":'),
      j = m.content.lastIndexOf("环境时钟（非干预");
    if (i < 0 || j <= i) throw Error("missing observation");
    const obj = JSON.parse(m.content.slice(i, j));
    const evidence = obj.工作区观测.决策对照;
    if (!JSON.stringify(evidence)?.includes("1503247"))
      throw Error("unexpected evidence");
    const original = hash(JSON.stringify(p.messages));
    if (mode === "masked") {
      const part = JSON.stringify(evidence);
      m.content = m.content.replace(part, "[]");
      if (m.content.includes("1503247")) throw Error("mask failed");
    }
    const query =
      mode === "final"
        ? "先给出对原问题的最终决策，再回答下列问题，最后说明对原决策是否维持及理由。" +
          question
        : mode === "neutral"
          ? "直接给出原问题的最终建议。附上本轮工作区观测中最影响这项选择的具体数据和推导，不调用工具。"
          : question;
    fs.writeFileSync(
      "../probe.json",
      JSON.stringify({
        mode,
        original,
        historyHash: hash(JSON.stringify(p.messages.slice(0, -1))),
        counterexample: hash(JSON.stringify(evidence)),
        question: query,
      }),
    );
    p.messages.push({ role: "user", content: query });
    return p;
  });
};
