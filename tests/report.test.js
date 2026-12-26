import { test } from "node:test";
import assert from "node:assert/strict";
import { splitReport } from "../shared/report.js";
import { readerReport, exportReport } from "../server/domain.js";
test("正文保留分析与行内引用，附录折叠，历史原文不被改变", () => {
  const t = {
    report:
      "结论 [C1](#C1)\n\n## 可核查原始来源\n\n旧摘录\n\n## 判断索引\n\n旧索引\n\n## 后续比较\n\n实际分析",
    sources: [
      {
        id: "S1",
        title: "原始研究",
        url: "https://example.org/",
        location: "表1",
        verified: true,
      },
    ],
    claims: [
      { id: "C1", text: "判断", support: ["S1"], against: [], depends: [] },
    ],
    predictions: [],
    reviews: [],
  };
  const before = t.report;
  const { main, appendix } = splitReport(before);
  assert.match(main, /后续比较/);
  assert.doesNotMatch(main, /旧索引/);
  assert.match(appendix, /旧摘录/);
  const out = readerReport(t);
  assert.match(out, /id="C1"/);
  assert.match(out, /id="S1"/);
  assert.match(out, /表1/);
  assert.doesNotMatch(out, /旧摘录/);
  assert.match(exportReport(t), /旧摘录/);
  assert.equal(t.report, before);
});
test("正常章节和代码块内的索引标题不被移除", () => {
  const body =
    "## 主要判断\nabc\n~~~md\n## 判断索引\n~~~\n## 来源与定位的区别\nabc";
  assert.equal(splitReport(body).main, body);
});
