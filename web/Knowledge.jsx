import React, { useState } from "react";
import { active, latest, when } from "./shared.jsx";
export function Diagnostics({ probe }) {
  if (!probe) return null;
  return (
    <section className="observation">
      <strong>
        {probe.id} · 隔离复算 {probe.runs.length} 次
      </strong>
      <p>{probe.domain}</p>
      {probe.crossings.map((c, i) => (
        <p key={i}>
          <b>
            {c.a} 与 {c.b}
          </b>
          　{c.name}{" "}
          {c.interval[0] === c.interval[1]
            ? "在 " + c.interval[0] + " 时相等"
            : "在 " + c.interval.join(" 到 ") + " 之间出现次序变化"}
          <br />
          <small>输出差值　{c.difference.join(" → ")}</small>
        </p>
      ))}
      {probe.note && <p className="error">{probe.note}</p>}
      {!probe.note && !probe.crossings.length && (
        <p>已采样点未发现次序变化。</p>
      )}
      <small>只比较原始数值。单位、优劣方向和取值可行性由研究者判定。</small>
      <details>
        <summary>参数、输出与变化幅度</summary>
        {probe.sensitivities?.map((x) => (
          <p key={x.name}>
            {x.name}　各输出极差 {JSON.stringify(x.spans)}
          </p>
        ))}
        {probe.runs.map((x, i) => (
          <div key={i}>
            {x.name ? x.name + " = " + x.value : "原值复现"}　
            {JSON.stringify(x.result)}
          </div>
        ))}
      </details>
    </section>
  );
}
export function Knowledge({ t, pick }) {
  const k = t.cognition;
  if (!k) return null;
  const signals = t.observations || [];
  return (
    <section className="knowledge">
      <h3>判断与反证</h3>
      <small>登记状态只反映可查的记录，未登记不等于未思考。</small>
      {k.prior && <p>延续前　{k.prior}</p>}
      {k.concerns.map((c) => (
        <div key={c.id} className="labblock">
          <button className="sel" onClick={() => pick(c.id)}>
            {c.id} · {c.kind}
          </button>{" "}
          {c.text}
          {t.worldView
            ?.filter(
              (m) =>
                m.session === t.id &&
                m.conflict &&
                m.affected.some(([id]) => id === c.id),
            )
            .map((m) => (
              <p key={m.id + (m.variable || "")}>
                关联情景存在不同排序 · {m.id} {m.variable}
              </p>
            ))}
          {c.assumptions?.length > 0 && (
            <p>假设　{c.assumptions.join(" · ")}</p>
          )}
          {c.alternatives.length > 0 && (
            <p>竞争解释　{c.alternatives.join(" · ")}</p>
          )}
          {c.challenge && <p>异议　{c.challenge}</p>}
          {c.limit && <p>条件　{c.limit}</p>}
          {c.gaps.length > 0 && <small>{c.gaps.join(" · ")}</small>}
        </div>
      ))}
      {!k.concerns.length && <p>当前没有登记需要区分的假设或异议。</p>}
      {k.unlinked.length > 0 && (
        <p>未关联判断的计算　{k.unlinked.join(" · ")}</p>
      )}
      {k.revisions.length > 0 && (
        <details>
          <summary>判断变更 · {k.revisions.length}</summary>
          {k.revisions.toReversed().map((r) => (
            <div className="labblock" key={r.id + r.version}>
              <b>
                {r.id} · v{r.version}　{r.before} → {r.after}
              </b>
              <p>{r.from}</p>
              <p>{r.to}</p>
              <small>{r.reason}</small>
            </div>
          ))}
        </details>
      )}
      {k.peer.map((p) => (
        <section key={p.id} className="observation">
          <b>
            {p.role} · {p.model}
          </b>
          <p>{p.answer}</p>
          {p.assumptions.length > 0 && (
            <p>指定假设　{p.assumptions.join(" · ")}</p>
          )}
          <small>
            同源材料 {p.common} 份　登记判断 {p.claims.length} 条　计算{" "}
            {p.experiments.length} 次
          </small>
          <a href={"#" + p.id}> 查看独立记录 ↗</a>
        </section>
      ))}
      {k.materials.links.map((d, i) => (
        <p key={i}>
          {d.type}　{d.a} · {d.b}
        </p>
      ))}
      {k.tables.map((d, i) => (
        <section className="observation" key={i}>
          <b>{d.type}</b>
          <p>{d.columns.join(" · ")}</p>
          {d.count && <p>重复 {d.count} 行</p>}
          {d.common?.map(([n, a, b]) => (
            <div key={n}>
              同一权重 {n}　{a} / {b}
            </div>
          ))}
          {d.separate?.map(([n, m, a, b]) => (
            <div key={n + m}>
              分别加权 {n} / {m}　{a} / {b}
            </div>
          ))}
          {d.nonzero?.map(([a, b, v], j) => (
            <div key={j}>
              {a} ∩ {b}　{v}
            </div>
          ))}
        </section>
      ))}
      {k.comparisons?.map((row, i) => (
        <section className="observation" key={i}>
          <strong>
            同名输出　
            <a href={"#" + row.a}>
              {row.a.slice(0, 8)} / {row.left}
            </a>{" "}
            与{" "}
            <a href={"#" + row.b}>
              {row.b.slice(0, 8)} / {row.right}
            </a>
          </strong>
          <p>
            {row.changed.length
              ? "差异 " +
                row.changed.length +
                " 项，次序改变 " +
                row.flipped.length +
                " 对"
              : "数值相同"}{" "}
            · 口径需另核
          </p>
          {row.changed.length > 0 && (
            <details>
              <summary>对照数值</summary>
              {row.changed.map(([k, a, b]) => (
                <div key={k}>
                  {k}　{a} → {b}
                </div>
              ))}
            </details>
          )}
        </section>
      ))}
      {k.probes.map((p) => (
        <Diagnostics key={p.id} probe={p} />
      ))}
      {signals.length > 0 && (
        <details className="signals">
          <summary>Pi 上下文观测 · {signals.length} 次变化</summary>
          {signals.toReversed().map((s, i) => (
            <details key={i}>
              <summary>
                {when(s.time)}　
                {Object.entries(s.delta)
                  .map(([key, n]) => key + (n > 0 ? "+" : "") + n)
                  .join(" · ") || "记录变化"}
              </summary>
              <pre>{JSON.stringify(s.data, null, 2)}</pre>
            </details>
          ))}
        </details>
      )}
    </section>
  );
}
export function Cases({ t, act }) {
  const [err, E] = useState("");
  if (t.host) return null;
  const candidates = [
    ...t.reviews.map((x) => ({
      ref: x.id,
      initial: t.predictions.find(
        (p) => p.id === x.id && p.version === x.version,
      )?.text,
      finding: x.verdict,
      evidence: x.evidence + " · " + x.reason,
    })),
    ...t.cognition.revisions.toReversed().map((x) => ({
      ref: x.id,
      initial: x.from,
      finding: x.to,
      evidence: x.reason === "更新判断" ? "" : x.reason,
    })),
    ...t.cognition.probes.flatMap((x) =>
      x.crossings.map((c) => ({
        ref: x.id,
        initial: "比较 " + c.a + " 和 " + c.b,
        finding:
          c.name + " 在 " + c.interval.join(" ~ ") + " 出现次序变化或相等",
        evidence: JSON.stringify(c),
        scope: x.domain,
      })),
    ),
  ];
  const refs = [
    ...new Set(
      [
        ...latest(t.sources).filter((x) => x.verified),
        ...latest(t.claims),
        ...t.calculations.filter((x) => !x.error),
        ...t.reviews,
      ].map((x) => x.id),
    ),
  ];
  return (
    <section className="caseBank">
      <h3>复核案例 · {t.cases?.length || 0}</h3>
      <small>
        {t.useCases
          ? "本课题可查阅 " + (t.caseIndex?.length || 0) + " 份历史案例。"
          : "本课题未启用历史案例。"}
      </small>
      {t.cases?.map((c) => (
        <details className="labblock" key={c.id}>
          <summary>
            {c.title} · {c.ref}
          </summary>
          <p>{c.initial}</p>
          <p>{c.finding}</p>
          <p>{c.evidence}</p>
          <p>{c.scope}</p>
          {!active(t) && (
            <button
              className="outline"
              onClick={() => act(t.id, { action: "case", remove: c.id })}
            >
              停止后续共享
            </button>
          )}
        </details>
      ))}
      {!active(t) && refs.length > 0 && (
        <details className="labblock">
          <summary>保存已复核案例</summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget;
              E("");
              try {
                await act(t.id, {
                  action: "case",
                  ...Object.fromEntries(new FormData(f)),
                });
                f.reset();
              } catch (e) {
                E(e.message);
              }
            }}
          >
            <small>
              只共享下列内容。启用历史案例的新课题可将它们发给所选模型。已查阅的副本会保留。
            </small>
            {candidates.length > 0 && (
              <label>
                带入待复核记录
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value === "") return;
                    const item = candidates[Number(e.target.value)],
                      form = e.currentTarget.form;
                    for (const key of [
                      "ref",
                      "initial",
                      "finding",
                      "evidence",
                      "scope",
                    ])
                      form.elements.namedItem(key).value = item[key] ?? "";
                  }}
                >
                  <option value="">选择记录</option>
                  {candidates.map((x, i) => (
                    <option key={i} value={i}>
                      {x.ref} · {x.finding?.slice(0, 55)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              核查依据
              <select name="ref">
                {refs.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {[
              ["title", "案例标题"],
              ["initial", "原判断"],
              ["finding", "复核后结论"],
              ["evidence", "核查依据与纠正原因"],
              ["scope", "适用条件"],
            ].map(([k, label]) => (
              <label key={k}>
                {label}
                <textarea
                  name={k}
                  required
                  maxLength={k === "title" ? 100 : 2000}
                />
              </label>
            ))}
            <label>
              <input type="checkbox" name="shareExperiment" />{" "}
              同时共享所选计算的程序、输出、输入文件名与哈希及重算记录（含替换数据）
            </label>
            <label>
              <input type="checkbox" name="shareInputs" />{" "}
              若已共享计算，允许使用此案例的任务在隔离环境重放并读取全部原始输入快照（含当时的课题资料）
            </label>
            <button className="outline">确认复核并共享</button>
            {err && <p className="error">{err}</p>}
          </form>
        </details>
      )}
    </section>
  );
}
