import { Revision } from "./Revision.jsx";
import { Worlds } from "./Worlds.jsx";
import { Knowledge, Cases } from "./Knowledge.jsx";
import React, { useState } from "react";
import { active, safe, when } from "./shared.jsx";
function Ranking({ run }) {
  if (!run.ranking) return null;
  const groups = run.groups || run.ranking.map((name) => [name]);
  return (
    <>
      <p>
        数值从高到低　{groups.map((group) => group.join(" = ")).join(" ＞ ")}
      </p>
      {run.changes?.map(({ name, before, after, delta }) => (
        <div key={name}>
          <small>
            {name}　{before} → {after}　变化 {delta > 0 ? "+" : ""}
            {Number(delta.toPrecision(10))}
          </small>
        </div>
      ))}
    </>
  );
}
function Experiment({ t, c, act }) {
  const [program, Program] = useState(c.command),
    [datasets, Datasets] = useState("{}"),
    [params, set] = useState("{}"),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const results = (t.replays || []).filter((x) => x.id === c.id);
  return (
    <details className="labblock">
      <summary>
        {c.id} · {c.error ? "运行失败" : "已执行"} · {when(c.time)} ·{" "}
        {c.inputs.length} 个输入
      </summary>
      <pre>{c.command}</pre>
      <pre>{c.output}</pre>
      <Ranking run={c} />
      {c.inputs.map((x) => (
        <small key={x.name}>
          {x.name} · {x.hash.slice(0, 12)}
          <br />
        </small>
      ))}
      {!active(t) && !t.host && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            B(true);
            E("");
            try {
              await act(t.id, {
                action: "replay",
                id: c.id,
                command: program,
                files: JSON.parse(datasets),
                params: JSON.parse(params),
              });
            } catch (err) {
              E(err.message);
            } finally {
              B(false);
            }
          }}
        >
          <label>
            覆盖参数（JSON，仅对读取 datasets/parameters.json 的脚本生效）
            <textarea
              aria-label={"重算参数 " + c.id}
              value={params}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <details>
            <summary>替换模型或数据</summary>
            <label>
              重算程序
              <textarea
                value={program}
                onChange={(e) => Program(e.target.value)}
              />
            </label>
            <label>
              替换输入（JSON，键为 datasets/ 下文件路径，值为文本）
              <textarea
                value={datasets}
                onChange={(e) => Datasets(e.target.value)}
              />
            </label>
          </details>
          <button className="outline" disabled={busy}>
            {busy ? "重算中…" : "隔离重算"}
          </button>
          {error && <p className="error">{error}</p>}
        </form>
      )}
      {results.toReversed().map((x) => (
        <div key={x.time}>
          <strong>
            {x.error || (x.identical ? "输出一致" : "输出有变化")}
          </strong>{" "}
          · {when(x.time)}
          <Ranking run={x} />
          {x.command && x.command !== c.command && <pre>{x.command}</pre>}
          {x.files && <pre>{JSON.stringify(x.files)}</pre>}
          {x.diff && <pre>{JSON.stringify(x.diff.sample, null, 2)}</pre>}
          {x.changed.length > 0 && <p>输入有变化 · {x.changed.join("、")}</p>}
          <pre>
            {JSON.stringify(x.params)}
            {"\n"}
            {x.output}
          </pre>
        </div>
      ))}
    </details>
  );
}
export function Lab({ t, act, pick }) {
  const [current, C] = useState(null),
    [query, Q] = useState("");
  const href = (name) =>
    "/api/" + t.id + "/artifact?name=" + encodeURIComponent(name);
  const list = (t.artifacts || []).filter((x) =>
    x.name.toLowerCase().includes(query.toLowerCase()),
  );
  const open = async (name) => {
    try {
      const res = await fetch(href(name));
      C({ name, text: await res.text() });
    } catch (e) {
      C({ name, text: e.message });
    }
  };
  return (
    <div className="lab pad">
      <Worlds t={t} />
      <Revision t={t} />
      <h3>独立会话 · {t.sessions?.length || 0}</h3>
      {!t.sessions?.length && (
        <small>{t.host ? "本会话独立运行" : "主 Pi 尚未委派研究"}</small>
      )}
      {t.sessions?.map((s) => (
        <a key={s.id} href={"#" + s.id} className="labblock">
          <strong>{s.role} ↗</strong> · {s.state}{" "}
          <small>
            {s.model} · {s.tokens || 0} tokens
          </small>
          <p className="clip">{s.question}</p>
          {s.answer && <p>{s.answer}</p>}
        </a>
      ))}
      {t.points?.length > 0 && (
        <details className="labblock">
          <summary>Pi 历史断点 · {t.points.length}</summary>
          {t.points.toReversed().map((p) => (
            <div key={p.leaf}>
              <small>
                {when(p.time)} · {p.tool} · {p.files} 文件 · {p.versions} 次登记
                · {p.leaf}
              </small>
              {t.state === "研究中" && !t.host && (
                <button
                  className="outline"
                  onClick={() => act(t.id, { action: "fork", leaf: p.leaf })}
                >
                  从此处分叉
                </button>
              )}
            </div>
          ))}
        </details>
      )}
      {t.comparisons?.map((c) => (
        <details className="labblock" key={c.id}>
          <summary>
            分支模型 · {c.id.slice(0, 8)} · {c.state}
          </summary>
          <p>{c.decision}</p>
          <small>
            共同原件 {c.sharedSources.length} 份 · 同名数值的差异不代表口径相同
          </small>
          {c.calculations.map((k) => (
            <div key={k.id}>
              <b>{k.id}</b>
              <pre>
                {JSON.stringify(k.constants)}
                {"\n"}
                {k.output}
              </pre>
            </div>
          ))}
          {c.diffs.map((d) => (
            <pre key={d.a + d.b}>
              {d.a} ↔ {d.b} · 数值次序变化 {d.reversals.length}
              {"\n"}
              {JSON.stringify(d.changes)}
            </pre>
          ))}
        </details>
      ))}
      {t.stress?.map((s) => (
        <details className="labblock" key={s.id}>
          <summary>
            {s.id} · 常量复算 {s.runs.length} 次
          </summary>
          <small>
            {s.domain} {s.note}
          </small>
          {s.runs.map((r, i) => (
            <div key={i}>
              <b>{JSON.stringify(r.values)}</b>
              <pre>
                {r.error ||
                  r.sample
                    .map(([n, a, b]) => n + " 行 · " + a + " → " + b)
                    .join("\n") ||
                  "输出一致"}
              </pre>
            </div>
          ))}
        </details>
      ))}
      <h3>判断与依赖 · {t.graph?.length || 0}</h3>
      {t.graph?.map((x) => (
        <div className="labblock" key={x.id}>
          <button className="sel" onClick={() => pick(x.id)}>
            {x.id} · {x.label}
          </button>{" "}
          {x.text}
          {[
            [x.support, "来源"],
            [x.dependencies, "前提"],
            [x.against, "反证"],
          ].map(
            ([ids, label]) =>
              ids.length > 0 && (
                <div key={label}>
                  <small>{label}</small>
                  {ids.map((id) => (
                    <button key={id} onClick={() => pick(id)}>
                      {id} ↗
                    </button>
                  ))}
                </div>
              ),
          )}
          {x.calculations.length > 0 && (
            <small>计算 · {x.calculations.join("、")}</small>
          )}
        </div>
      ))}
      <h3>原始资料 · {t.library?.length || 0}</h3>
      {t.library?.map((item) => (
        <div className="labblock" key={item.path}>
          <a
            href={safe(item.url) ? item.url : undefined}
            target="_blank"
            rel="noreferrer"
          >
            {item.title || item.url} ↗
          </a>
          <p>
            <small>
              {item.child && "协作会话导入 · "}
              {item.pages ? item.pages + " 页 · " : ""}
              {item.length.toLocaleString()} 字符 · {when(item.time)} · SHA256{" "}
              {item.hash.slice(0, 12)}
            </small>
          </p>
          <a href={href(item.file)} download>
            下载原件
          </a>{" "}
          <button onClick={() => open(item.path)}>阅读全文</button>
        </div>
      ))}
      <h3>计算与复现 · {t.calculations?.length || 0}</h3>
      {t.calculations?.map((c) => (
        <Experiment key={c.id} t={t} c={c} act={act} />
      ))}
      <Knowledge t={t} pick={pick} />
      <Cases t={t} act={act} />
      <h3>研究文件</h3>
      <input
        type="search"
        placeholder="按文件名筛选"
        value={query}
        onChange={(e) => Q(e.target.value)}
      />
      {list.map((x) => (
        <div className="labfile" key={x.name}>
          {/\.(pdf|html|bin)$/.test(x.name) ? (
            <span>{x.name}</span>
          ) : (
            <button onClick={() => open(x.name)}>{x.name}</button>
          )}
          <a href={href(x.name)} download>
            {Math.ceil(x.size / 1024)} KB ↓
          </a>
        </div>
      ))}
      {current && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => C(null)}
        >
          <header>
            <button onClick={() => C(null)}>关闭</button>
            <b>{current.name}</b>
          </header>
          <pre>{current.text}</pre>
        </dialog>
      )}
    </div>
  );
}
