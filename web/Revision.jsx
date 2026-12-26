import { DecisionBasis } from "./DecisionBasis.jsx";
import React from "react";
export function Revision({ t }) {
  const r = t.revision;
  if (
    !r ||
    (!r.beliefs.length &&
      !r.reg?.vars?.length &&
      !r.rules?.length &&
      !r.decisions?.rivals.models.length &&
      !(r.decisions?.branches.length > 1))
  )
    return null;
  const adverse = r.beliefs.filter(
    (x) => x.paths.length && x.status !== "已撤回",
  );
  return (
    <section className="worlds">
      <h3>判断依据 · {adverse.length} 项关联变化</h3>
      <small>
        只显示证据和计算的影响，保留研究员原判断。数值反转仅适用于所列情景。
      </small>
      <DecisionBasis state={r.decisions} />
      {adverse.map((c) => (
        <details className="labblock" key={c.id}>
          <summary>
            {c.id} · v{c.version} · {c.status}
          </summary>
          <p>{c.text}</p>
          {c.assumptions?.map((x, i) => (
            <p key={i}>假设 · {x}</p>
          ))}
          {c.paths.map((x, i) => (
            <p key={i}>
              {x.path.join(" ← ")} · {x.type} {x.source || x.experiment}{" "}
              {x.variable}
            </p>
          ))}
          {!!c.support?.length && (
            <small>原支持记录　{c.support.join("、")}</small>
          )}
        </details>
      ))}
      {r.bindings.map((b) => (
        <details
          className="labblock"
          key={
            b.计算 +
            b.反转见证[0].输出 +
            Object.keys(b.反转见证[0].变化输入).join()
          }
        >
          <summary>{b.计算} · 变量与反转条件</summary>
          <p>{b.约束}</p>
          {b.反转见证.map((w, i) => (
            <p key={i}>
              固定 {JSON.stringify(w.固定输入)}　改变{" "}
              {JSON.stringify(w.变化输入)}
              <br />
              {w.输出} = {w.取值.join(" / ")}　比较基准 {w.比较.join(" = ")}
            </p>
          ))}
        </details>
      ))}
      {r.rules?.map((x, i) => (
        <details key={i} className="labblock">
          <summary>
            {x.claim} v{x.version} · {x.current ? x.status : "历史版本"}
          </summary>
          <pre>{JSON.stringify(x, null, 2)}</pre>
        </details>
      ))}
      {!!r.reg?.vars.length && (
        <details className="labblock">
          <summary>计算变量 · {r.reg.vars.length}</summary>
          {r.reg.vars.map((v) => (
            <p key={v.uid}>
              {v.id} = {v.expr}　
              <small>
                {v.uid} · 行 {v.line}
              </small>
              {v.def && (
                <>
                  <br />
                  {JSON.stringify(v.def)}
                </>
              )}
              {v.issue}
            </p>
          ))}
        </details>
      )}
      {r.reg?.errors?.map((e, i) => (
        <p className="error" key={i}>
          {e}
        </p>
      ))}
      <details className="labblock">
        <summary>依据修订记录</summary>
        <pre>{JSON.stringify(t.revisionLog, null, 2)}</pre>
      </details>
    </section>
  );
}
