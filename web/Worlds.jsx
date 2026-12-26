import React from "react";
const fmt = (x) =>
  Number(x.toPrecision(7)).toLocaleString("zh-CN", {
    maximumSignificantDigits: 7,
  });
function pairs(map) {
  return Object.entries(map || {})
    .map(([k, v]) => k + " " + fmt(v))
    .join(" · ");
}
export function Worlds({ t }) {
  const rows = t.worldView || [];
  if (!rows.length && !t.worldHistory?.length) return null;
  return (
    <section className="worlds">
      <h3>决策对照 · {rows.length}</h3>
      {t.modelPairs?.map((p) => (
        <details key={JSON.stringify(p.models)} className="labblock">
          <summary>
            {p.flip ? "相同约束下模型选择相反" : "同约束模型对照"} ·{" "}
            {p.models.join(" / ")}
          </summary>
          <p>按相同变量域、约束与选项名配对，单位和含义需另行核对。</p>
          {p.models.map((id, i) => (
            <p key={id}>
              {id} v{p.versions[i]} ·{" "}
              {p.winners[i].join("、") || "无共同优胜项"}　
              {p.assumptions[i].join("、")}
            </p>
          ))}
        </details>
      ))}
      {rows.map((m) => (
        <details
          className="labblock"
          key={[m.session, m.id, m.variable].join(":")}
          open={m.conflict || undefined}
        >
          <summary>
            {m.error
              ? "模型未通过校验"
              : m.conflict
                ? "选择随情景改变"
                : m.variable
                  ? "均值分解"
                  : "共同最优 · " + m.common.join("、")}
            　{m.title || m.variable}{" "}
          </summary>
          <small>
            {m.session === t.id ? "本会话" : "分支 " + m.session.slice(0, 8)} ·{" "}
            {m.origin} · {m.id}
            {m.version ? " · v" + m.version : ""}
          </small>
          {m.error ? (
            <p className="error">{m.error}</p>
          ) : (
            <>
              <p>{m.scope}</p>
              {m.variable && (
                <>
                  <p>
                    总体均值 {fmt(m.mean)}　等人数子群{" "}
                    {m.submeans.map(fmt).join(" / ")}
                  </p>
                  {m.rows.map((r) => (
                    <p key={r.line + r.denominator}>
                      第 {r.line} 行 · 首列 {fmt(r.index)}　基准 {r.denominator}{" "}
                      {fmt(r.reference)}
                      <br />
                      两组输出 {r.conditional
                        .map(fmt)
                        .join(" / ")}　第二组权重 {fmt(100 * r.switchWeight)}%
                      时打平
                    </p>
                  ))}
                </>
              )}
              {m.spec && (
                <>
                  <p>
                    {m.feasible} / {m.count} 个组合满足约束
                  </p>
                  {m.spec.assumptions.map((s, i) => (
                    <p key={i}>假设 · {s}</p>
                  ))}
                  <small>选择各行动的最大机会损失</small>
                  <p>{pairs(m.regret)}</p>
                  {m.prior ? (
                    <>
                      <p>给定先验的期望收益　{pairs(m.prior.expected)}</p>
                      <p>
                        完美信息价值 {fmt(m.prior.evpi)}　单独获知各变量的价值　
                        {pairs(m.prior.info)}
                      </p>
                    </>
                  ) : (
                    <small>未给联合先验，不计算信息价值</small>
                  )}
                </>
              )}
              {(m.witnesses || m.rank?.witnesses)?.map((w, i) => (
                <p key={i}>
                  {pairs(w.x)} → {pairs(w.payoffs)}　最优 {w.winners.join("、")}
                </p>
              ))}
              {m.affected?.length > 0 && (
                <p>
                  关联判断　
                  {m.affected
                    .map(([id, , state]) => id + " " + state)
                    .join(" · ")}
                </p>
              )}
              <details>
                <summary>模型与复算记录</summary>
                <pre>{JSON.stringify(m, null, 2)}</pre>
              </details>
            </>
          )}
        </details>
      ))}
      {!!t.worldHistory?.length && (
        <details className="labblock">
          <summary>历史模型 · {t.worldHistory.length}</summary>
          <pre>{JSON.stringify(t.worldHistory, null, 2)}</pre>
        </details>
      )}
    </section>
  );
}
