import React, { useState } from "react";
import {} from "lucide-react";
import { when, date, Modal } from "./shared.jsx";
function Forecasts({ items, act }) {
  const [pending, P] = useState(null);
  const rows = items.flatMap((t) =>
    t.predictions
      .filter((p) => p.time >= t.created)
      .map((p) => ({
        t,
        p,
        r: t.reviews.findLast((x) => x.id === p.id && x.version === p.version),
      })),
  );
  const nums = ["正确", "错误", "待验证", "证据不足"].map(
    (v) => rows.filter((x) => (x.r?.verdict || "待验证") === v).length,
  );
  return (
    <>
      <h1>预测复核</h1>
      <div className="stats">
        {["正确", "错误", "待验证", "证据不足"].map((s, i) => (
          <div key={s}>
            {s}
            <b>{nums[i]}</b>
          </div>
        ))}
        {!!(nums[0] + nums[1]) && (
          <div>
            准确率<b>{((nums[0] / (nums[0] + nums[1])) * 100).toFixed(1)}%</b>
          </div>
        )}
      </div>
      {!rows.length && (
        <div className="card empty">
          尚无记录。含验证日期和判定规则的预测会保存在这里。
        </div>
      )}
      {rows.map(({ t, p, r }) => (
        <section className="card pad" key={t.id + p.id + p.version}>
          <a href={"#" + t.id}>{t.question}</a>
          <h3>{p.text}</h3>
          <p>
            v{p.version} · {when(p.time)} 提出 · {p.due} 验证
          </p>
          <p>
            指标 {p.metric}　基准 {p.base}
          </p>
          <p>判定规则　{p.rule}</p>
          {t.reviews
            .filter((x) => x.id === p.id && x.version === p.version)
            .map((x) => (
              <p key={x.time}>
                {when(x.time)} · {x.verdict} · {x.evidence} · {x.reason}
              </p>
            ))}
          <button
            className="outline"
            disabled={date(Date.now()) < p.due}
            onClick={() => P({ t, p })}
          >
            {r ? "再次复核" : date(Date.now()) < p.due ? "待验证" : "开始复核"}
          </button>
        </section>
      ))}
      {pending && (
        <Modal close={() => P(null)} title="按原标准复核">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await act(pending.t.id, {
                action: "review",
                id: pending.p.id,
                version: pending.p.version,
                ...Object.fromEntries(new FormData(e.target)),
              });
              P(null);
            }}
          >
            <p>{pending.p.rule}</p>
            <select name="verdict">
              <option>正确</option>
              <option>错误</option>
              <option>证据不足</option>
            </select>
            <textarea
              required
              name="evidence"
              placeholder="现实数据、统计口径与来源"
            />
            <textarea
              required
              name="reason"
              placeholder="对照原规则给出理由。错误时分析事实、假设、推导或遗漏变量。"
            />
            <button className="primary">保存复核</button>
          </form>
        </Modal>
      )}
    </>
  );
}
export { Forecasts };
