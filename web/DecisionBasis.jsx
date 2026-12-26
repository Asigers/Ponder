import React, { useState } from "react";
const number = (x) =>
  typeof x === "number"
    ? Number(x.toPrecision(8)).toLocaleString("zh-CN", {
        maximumSignificantDigits: 8,
      })
    : String(x);
function Comparison({ m }) {
  const [a, b] = m.inputs;
  const [selected, set] = useState(
    Math.max(
      0,
      m.table.findIndex((r) => r.flip),
    ),
  );
  const row = m.table[selected] || m.table[0],
    ref = m.terms[m.reference];
  return (
    <details className="labblock scenario">
      <summary>
        {m.calc} · 条件比较 · {m.table.filter((x) => x.flip).length} 组反转
      </summary>
      <label>
        选择 {a}{" "}
        <select value={row.index} onChange={(e) => set(e.target.selectedIndex)}>
          {m.table.map((r) => (
            <option value={r.index} key={r.index}>
              {number(r.index)}
            </option>
          ))}
        </select>
      </label>
      <p>
        {m.output} 与 {m.reference} = {number(ref)} 的比较
      </p>
      <table>
        <thead>
          <tr>
            <th>{b}</th>
            <th>{m.output}</th>
            <th>相差</th>
          </tr>
        </thead>
        <tbody>
          {m.range.map((v, i) => (
            <tr key={v}>
              <td>{number(v)}</td>
              <td>{number(row.outputs[i])}</td>
              <td>
                {row.outputs[i] > ref ? "+" : ""}
                {number(row.outputs[i] - ref)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {row.flip ? (
        <p>
          同一 {a} 下排序反转。只混合首尾两种情景时，末行权重为{" "}
          {number(100 * row.mix)}% 时打平。
        </p>
      ) : (
        <p>在列出的首尾情景间没有严格反转。</p>
      )}
      <small>
        混合权重是临界值，尚无个人归组概率的观测。这里只比较计算输出。
      </small>
      <details>
        <summary>表达式与版本</summary>
        <pre>
          {JSON.stringify({ version: m.version, terms: m.terms }, null, 2)}
        </pre>
      </details>
    </details>
  );
}
export function DecisionBasis({ state: d }) {
  if (!d) return null;
  const invalid = d.basis.filter((x) => !x.eligible);
  return (
    <>
      {d.programs.map((m) => (
        <Comparison m={m} key={m.version} />
      ))}
      {!!d.candidates.length && (
        <details className="labblock">
          <summary>存在反例的候选条件 · {d.candidates.length}</summary>
          {d.candidates.map((c, i) => (
            <p key={i}>
              {c.claim} v{c.version} · {c.condition}　{c.calculation} 的{" "}
              {c.unresolved} 变化时，保持 {JSON.stringify(c.fixed)}，输出为{" "}
              {c.outputs.map(number).join(" / ")}，基准 {number(c.reference)}
              。文字匹配尚未确认命题范围。
            </p>
          ))}
        </details>
      )}
      {!!d.checks.length && (
        <details className="labblock">
          <summary>
            变量可比性 · {d.checks.filter((x) => x.conflicts.length).length}{" "}
            项差异
          </summary>
          {d.checks.map((x, i) => (
            <div key={i}>
              <p>
                {x.claim} {x.ids.join(" / ")}
              </p>
              {x.conflicts.map((c) => (
                <p key={c.field}>
                  {c.field}　{c.values.map((v) => v ?? "未声明").join(" / ")}
                </p>
              ))}
              {!!x.missing.length && (
                <small>未确认　{x.missing.join("、")}</small>
              )}
            </div>
          ))}
        </details>
      )}
      {!!d.basis.length && (
        <details className="labblock">
          <summary>判断路径 · {invalid.length} 项失效</summary>
          {d.basis.map((b) => (
            <p key={b.claim}>
              {b.claim} v{b.version}　
              {!b.eligible
                ? [b.reason.join("、"), b.path?.join(" ← ")].join("　")
                : b.conditional
                  ? "有待核对的条件"
                  : b.route.length
                    ? "保留路径　" + b.route.join(" + ")
                    : "未发现前提失效"}
            </p>
          ))}
          <small>保留路径只表示未触发失效条件，不能证明判断正确。</small>
        </details>
      )}
      {(d.branches.length > 1 || d.rivals.models.length > 1) && (
        <details className="labblock">
          <summary>
            竞争模型 · {d.branches.length} 个会话 ·{" "}
            {d.rivals.pairs.filter((x) => x.opposed).length} 组分歧
          </summary>
          {d.branches.map((b) => (
            <details key={b.id}>
              <summary>
                {b.id?.slice(0, 8)} · {b.leaf || "独立起点"} · {b.inputs.length}{" "}
                份原件
              </summary>
              <p>{b.position}</p>
              {b.assumptions.map(([id, text]) => (
                <p key={id}>
                  假设 {id}　{text}
                </p>
              ))}
              {b.predictions.map(([id, text]) => (
                <p key={id}>
                  预测 {id}　{text}
                </p>
              ))}
            </details>
          ))}
          {d.rivals.models.map((m) => (
            <p key={JSON.stringify(m.id)}>
              {m.id[0]?.slice(0, 8)} · {m.title} v{m.id[2]}　共同最优{" "}
              {m.common.join("、") || "无"}
            </p>
          ))}
          {d.rivals.pairs.map((p, i) => (
            <div key={i}>
              <p>
                {p.ids
                  .map(
                    ([id, file, v]) => id.slice(0, 8) + "/" + file + " v" + v,
                  )
                  .join(" ↔ ")}
                　共同输入 {p.shared}，相反排序 {p.opposed}
              </p>
              {p.point && <pre>{JSON.stringify(p.point, null, 2)}</pre>}
            </div>
          ))}
          {d.rivals.truncated && <small>显示前 48 个模型对。</small>}
        </details>
      )}
    </>
  );
}
