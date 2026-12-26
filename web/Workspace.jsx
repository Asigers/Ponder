import { Lab } from "./Lab.jsx";
import { Model } from "./Model.jsx";
import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Plus,
  Pause,
  Play,
  Square,
  Download,
  Send,
  Activity,
  Lightbulb,
} from "lucide-react";
import {
  latest,
  when,
  fmt,
  safe,
  active,
  Status,
  Modal,
  Attach,
} from "./shared.jsx";
import { Create } from "./Home.jsx";
import { Graph, Feed, Paper, Detail } from "./Evidence.jsx";
function Timer({ t }) {
  const [now, N] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => N(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(
    0,
    t.left - (t.started ? Math.max(0, now - t.started) : 0),
  );
  return (
    <span>
      已用 {fmt(t.total - left)}　剩余 {fmt(left)}
    </span>
  );
}
function Workspace({ t, act, onCreate }) {
  const [tab, T] = useState(t.report ? "报告" : t.adaptive ? "工作区" : "路径"),
    [selected, S] = useState(""),
    [fork, F] = useState(null),
    [note, N] = useState(""),
    [extend, E] = useState(false),
    [version, V] = useState(-1);
  const [selection, setModel] = useState(null);
  const [peer, setPeer] = useState(null);
  const action = (action, extra) => act(t.id, { action, ...extra });
  const cs = latest(t.claims),
    ss = latest(t.sources),
    ns = latest(t.nodes);
  const readings = t.events.filter((e) => !e.error && safe(e.url));
  const choose = (id) => {
    S(id);
    document.querySelector("aside")?.scrollTo(0, 0);
    if (innerWidth < 900 && id)
      setTimeout(() => document.querySelector("aside")?.scrollIntoView(), 50);
  };
  const snapshotTime = tab === "报告" ? t.reports[version]?.time : null;
  const evidence = snapshotTime
    ? {
        ...t,
        ...Object.fromEntries(
          ["claims", "sources", "nodes", "predictions"].map((k) => [
            k,
            t[k].filter((x) => x.time <= snapshotTime),
          ]),
        ),
      }
    : t;
  const tabs = [
    ...(t.adaptive ? ["工作区"] : []),
    "路径",
    "观点",
    "来源",
    "动态",
    "报告",
    "对比",
  ];
  return (
    <div className="work">
      <header>
        <a href="#home">
          <ArrowLeft />
          返回首页
        </a>
        <span className="grow" />
        <Status t={t} />
        <Timer t={t} />
      </header>
      <h1>{t.question}</h1>
      {t.adaptive && !t.host && (
        <div className="method">
          <button onClick={() => T("工作区")}>工作区 ↗</button>
          <small>
            {1 + (t.sessions?.length || 0)} 个 Pi 会话 ·{" "}
            {(t.library || []).length} 份原件 · {(t.calculations || []).length}{" "}
            条计算记录 ·{" "}
            {(
              (t.tokens || 0) +
              (t.sessions || []).reduce((n, x) => n + (x.tokens || 0), 0)
            ).toLocaleString()}{" "}
            tokens
          </small>
          {!active(t) && (
            <small>
              {cs.length
                ? ss.filter((s) => s.verified).length +
                  " / " +
                  ss.length +
                  " 条引文已匹配 · " +
                  (t.graph || []).filter((x) =>
                    ["待验证", "需复核", "有争议", "循环依赖"].includes(
                      x.label,
                    ),
                  ).length +
                  " 项判断待核对"
                : "本次未单独登记判断"}
            </small>
          )}
        </div>
      )}
      {t.host && (
        <p>
          <a href={"#" + t.host}>← 返回主研究</a> · {t.role} ·
          会话控制在主研究页
        </p>
      )}
      {t.owner &&
        t.calculationErrors?.map((e, i) => (
          <div className="warning" key={i}>
            算式不一致　{e.expression}，左侧复算为 {e.computed}
          </div>
        ))}
      {t.owner && (
        <p>
          <a href={"#" + t.owner}>← 返回联合研究</a>　{t.role} ·
          暂停与延时在联合研究页操作
        </p>
      )}
      {t.members && (
        <section className="team card">
          <b>{t.verification}</b> · 当前展示{t.shown}
          <div className="candidates">
            {t.members.map((m) => (
              <a key={m.id} href={"#" + m.id}>
                <strong>
                  {m.label && m.label + " · "}
                  {m.role} ↗
                </strong>
                <small>
                  {m.state} · {m.computations} 次计算 ·{" "}
                  {m.tokens.toLocaleString()} tokens
                </small>
                <small>{m.model}</small>
                {m.calculationErrors?.length > 0 && (
                  <small className="error">
                    {m.calculationErrors.length} 处算式不符
                  </small>
                )}
                <p className="clip">{m.answer}</p>
              </a>
            ))}
          </div>
          {t.candidates?.every((c) => c.report) && (
            <details>
              <summary>并排阅读两份原始报告</summary>
              <div className="originals">
                {t.candidates.map((c) => (
                  <div key={c.id}>
                    <a href={"#" + c.id}>{c.label} · 核对依据 ↗</a>
                    <Paper
                      body={c.report}
                      pick={() => {
                        location.hash = c.id;
                      }}
                    />
                  </div>
                ))}
              </div>
            </details>
          )}
          {t.overlap && t.overlap.A + t.overlap.B > 0 && (
            <details>
              <summary>
                已匹配原文的网页 · A {t.overlap.A} 篇 · B {t.overlap.B} 篇 ·
                共同引用 {t.overlap.shared.length} 篇
              </summary>
              <p>按网址比较，转载同一调查的不同页面仍需核查原始出处。</p>
              {t.overlap.shared.filter(safe).map((url) => (
                <p key={url}>
                  <a href={url} target="_blank" rel="noreferrer">
                    {url}
                  </a>
                </p>
              ))}
            </details>
          )}
          {t.assessment && (
            <details open={t.disputes.length > 0}>
              <summary>盲审意见 · {t.disputes.length} 项异议</summary>
              <p>{t.assessment}</p>
              {t.disputes.map((d) => (
                <div key={d.id}>
                  <b>
                    {d.id} · {d.status} · {d.refs.join("、")}
                  </b>
                  <p>{d.problem}</p>
                  <p>检验方法　{d.test}</p>
                  {d.result && (
                    <p>
                      裁决　{d.result} · {d.claim}
                    </p>
                  )}
                </div>
              ))}
            </details>
          )}
        </section>
      )}
      <div className="tools">
        <span className="grow">
          {t.selection || t.model || "Pi"} · 已探索{" "}
          {ns.filter((x) => x.state !== "待探索").length} 个问题 · {cs.length}{" "}
          项判断 · {ss.length} 份资料
        </span>
        {!t.host && !t.owner && t.state === "研究中" && (
          <button onClick={() => action("pause")}>
            <Pause />
            暂停
          </button>
        )}
        {!t.host && ["暂停", "故障"].includes(t.state) && (
          <>
            <Model value={selection ?? t.selection ?? ""} onChange={setModel} />
            {t.adaptive && (
              <>
                <small>协作</small>
                <Model
                  label="恢复协作模型"
                  fallback="跟随主模型"
                  value={peer ?? t.peer ?? ""}
                  onChange={setPeer}
                />
              </>
            )}
            <button
              className="primary"
              onClick={async () => {
                await action("resume", {
                  peer: t.adaptive ? (peer ?? t.peer ?? "") : undefined,
                  selection:
                    selection ?? (t.team ? undefined : (t.selection ?? "")),
                });
                setModel(null);
                setPeer(null);
              }}
            >
              <Play />
              {t.closing ? "继续整理报告" : "恢复研究"}
            </button>
          </>
        )}
        {t.incomplete && (
          <button onClick={() => E("completeReview")}>继续未完成的复核</button>
        )}
        {t.verification === "仍有未决异议" && (
          <button onClick={() => E("revisit")}>继续复核异议</button>
        )}
        {!t.host &&
          !t.owner &&
          !t.closing &&
          ["研究中", "暂停", "故障"].includes(t.state) && (
            <button onClick={() => E(true)}>
              <Plus />
              延时
            </button>
          )}
        {!t.host && !t.owner && ["研究中", "暂停"].includes(t.state) && (
          <button onClick={() => action("finish")}>
            <Square />
            提前结束
          </button>
        )}
        {!active(t) && (
          <button className="primary" onClick={() => F("")}>
            继续研究
            <ArrowUpRight />
          </button>
        )}
        {t.report && (
          <a className="outline" href={"/api/" + t.id + "/export?full"}>
            导出完整记录
          </a>
        )}
        {t.report && (
          <a className="outline" href={"/api/" + t.id + "/export"}>
            <Download />
            导出
          </a>
        )}
      </div>
      {extend && (
        <Modal title="延长有效研究时间" close={() => E(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await action(typeof extend === "string" ? extend : "extend", {
                minutes: Number(e.target.minutes.value),
              });
              E(false);
            }}
          >
            <input
              type="number"
              defaultValue="15"
              min="1"
              name="minutes"
              required
            />{" "}
            分钟 <button className="primary">确认</button>
          </form>
        </Modal>
      )}
      {fork !== null && (
        <Modal close={() => F(null)} title="新建延续研究">
          <Create parent={t} branch={fork} onCreate={onCreate} />
        </Modal>
      )}
      {t.state === "故障" && (
        <div className="warning">
          <b>{t.quota ? "模型用量或请求频率受限" : "运行中断"}</b>
          <p>
            已保留研究成果，计时已停止。
            {t.quota
              ? "等额度恢复后手动继续，或选择其他模型立即恢复。"
              : "排除故障或更换模型后手动继续。"}
            {t.closing ? "只继续整理已有材料。" : ""}
          </p>
          <details>
            <summary>查看错误与服务商提示</summary>
            <pre>{t.error || t.events.at(-1)?.detail}</pre>
          </details>
        </div>
      )}
      {selection !== null && selection !== t.selection && (
        <small>恢复后，所选模型将接收本次研究的会话和资料。</small>
      )}
      {t.state !== "故障" && (t.issues?.length > 0 || t.error) && (
        <div className="warning">{t.error || t.issues.join(" · ")}</div>
      )}
      <div className="summary">
        <Lightbulb />
        <div>
          <b>
            {t.operation?.split(" · {")[0] ||
              ns.find((x) => x.state === "进行中")?.title ||
              t.state}
          </b>
          <p>{t.answer || "尚未发布阶段性结论"}</p>
          {t.preview && (
            <details open>
              <summary>正在撰写 · 未交付</summary>
              <pre>{t.preview}</pre>
            </details>
          )}
          {t.open && (
            <details>
              <summary>未决问题与验证方法</summary>
              {t.open}
            </details>
          )}
          {!active(t) && t.stop && (
            <details>
              <summary>停止依据</summary>
              {t.stop}
            </details>
          )}
          <details>
            <summary>研究要求与资料</summary>
            <pre>{t.context || "无补充资料"}</pre>
          </details>
        </div>
      </div>
      <div className="columns">
        <section className="card panel">
          <div className="tabs">
            {tabs.map((x) => (
              <button
                key={x}
                onClick={() => {
                  T(x);
                  S("");
                }}
                className={tab === x ? "sel" : ""}
              >
                {x}
              </button>
            ))}
          </div>
          {tab === "工作区" && <Lab t={t} act={act} pick={choose} />}
          {tab === "路径" && <Graph t={t} pick={choose} selected={selected} />}
          {tab === "动态" && <Feed t={t} />}
          {tab === "观点" && (
            <div className="pad">
              {!cs.length && "暂无已发布观点"}
              {cs.map((c) => (
                <button
                  className="line"
                  key={c.id}
                  onClick={() => choose(c.id)}
                >
                  <small>
                    {c.id} · {c.kind} ·{" "}
                    {t.stale.includes(c.id) ? "待复核" : c.state} · v{c.version}
                  </small>
                  {c.text}
                </button>
              ))}
              {latest(t.predictions).map((p) => (
                <button
                  className="line"
                  key={p.id}
                  onClick={() => choose(p.id)}
                >
                  <small>
                    {p.id} · 预测 · {p.due} 复核
                  </small>
                  {p.text}
                </button>
              ))}
            </div>
          )}
          {tab === "来源" && (
            <div className="pad">
              {ss.length} 份资料 · 按登记的原始来源归为{" "}
              {new Set(ss.map((s) => s.origin)).size} 组
              {ss.map((s) => (
                <button
                  key={s.id}
                  className="line"
                  onClick={() => choose(s.id)}
                >
                  <small>
                    {s.id} · {s.origin} · {s.verified ? "已匹配原文" : "未匹配"}
                  </small>
                  {s.title}
                  <p>{s.summary}</p>
                </button>
              ))}
              {readings.length > 0 && (
                <>
                  <h3>已读取的资料</h3>
                  <small>
                    以下是工具返回的正文，尚未引用的内容不计入证据。
                  </small>
                  {readings.map((e, i) => (
                    <details key={i}>
                      <summary>
                        {e.detail
                          .split("\n")[0]
                          .replace(/^#+/, "")
                          .slice(0, 80) || e.url}
                      </summary>
                      <a href={e.url} target="_blank" rel="noreferrer">
                        {when(e.time)} · 打开原文 ↗
                      </a>
                      <pre>{e.detail}</pre>
                    </details>
                  ))}
                </>
              )}
            </div>
          )}
          {tab === "报告" && (
            <>
              <select
                className="version"
                value={version}
                onChange={(e) => V(Number(e.target.value))}
              >
                <option value="-1">当前报告</option>
                {t.reports.map((x, i) => (
                  <option key={i} value={i}>
                    v{i + 1} · {when(x.time)}
                  </option>
                ))}
              </select>
              {version === -1 && t.worldView?.some((m) => m.conflict) && (
                <div className="pad">
                  <button className="outline" onClick={() => T("工作区")}>
                    查看决策对照 ·{" "}
                    {t.worldView.filter((m) => m.conflict).length}{" "}
                    项情景出现选择分歧
                  </button>
                </div>
              )}
              <Paper
                body={
                  t.reports[version]?.text ||
                  t.preview ||
                  t.report ||
                  t.answer ||
                  "尚无报告"
                }
                pick={choose}
              />
            </>
          )}
          {tab === "对比" && (
            <div className="pad">
              {t.baseline && (
                <>
                  <a href={"#" + t.parent}>查看原研究 ↗</a>
                  <p>{t.baseline.answer}</p>
                  <h3>当前判断</h3>
                  <p>{t.answer}</p>
                  {cs.map((c) => {
                    const old = t.baseline.claims.find((x) => x.id === c.id);
                    return (
                      <button
                        className="line"
                        key={c.id}
                        onClick={() => choose(c.id)}
                      >
                        <small>
                          {old
                            ? old.version === c.version
                              ? "保留"
                              : "修订"
                            : "新增"}
                        </small>
                        {old && old.text !== c.text && <del>{old.text}</del>}
                        {c.text}
                      </button>
                    );
                  })}
                </>
              )}
              <h3>阶段成果快照</h3>
              {t.history.toReversed().map((x, i) => (
                <details key={i}>
                  <summary>
                    {when(x.time)} · {x.answer || "方向更新"}
                  </summary>
                  <pre>{JSON.stringify(x.delta, null, 2)}</pre>
                </details>
              ))}
            </div>
          )}
        </section>
        <aside className="card">
          {selected ? (
            <Detail t={evidence} id={selected} pick={choose} fork={F} />
          ) : (
            <>
              <header>
                <h3>
                  <Activity />
                  实时动态
                </h3>
              </header>
              <Feed t={t} />
            </>
          )}
        </aside>
      </div>
      <section className="card pad intervention">
        <header>
          <h3>用户干预 · {selected || "整个课题"}</h3>
          {!t.host && !t.owner && t.state === "研究中" && (
            <Attach append={(x) => N((n) => n + x)} />
          )}
        </header>
        {!t.host && !t.owner && t.state === "研究中" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await action("input", { target: selected, detail: note });
              N("");
            }}
          >
            <textarea
              required
              placeholder="补充证据、质疑观点、要求深入或停止某个方向…"
              value={note}
              onChange={(e) => N(e.target.value)}
            />
            <button className="primary">
              <Send />
              发送
            </button>
          </form>
        )}
        {!t.inputs.length && t.state !== "研究中" && (
          <small>本次暂无干预记录</small>
        )}
        {t.inputs.toReversed().map((x) => {
          const a = t.responses.findLast((y) => y.id === x.id);
          return (
            <details open key={x.id}>
              <summary>
                {x.target} · {a ? "已回应" : x.received ? "已接收" : "已提交"} ·{" "}
                {x.detail.slice(0, 75)}
              </summary>
              <pre>{x.detail}</pre>
              {a?.impact}
              {a?.claims.map((k) => (
                <button key={k} onClick={() => choose(k)} className="cite">
                  {k}
                </button>
              ))}
            </details>
          );
        })}
      </section>
    </div>
  );
}
export { Workspace };
