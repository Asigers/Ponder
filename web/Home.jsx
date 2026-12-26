import { Model } from "./Model.jsx";
import React, { useState, useRef } from "react";
import {
  ArrowUpRight,
  Search,
  Clock3,
  BookOpen,
  FileText,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react";
import { latest, when, Status, Attach } from "./shared.jsx";
const topics = [
  "未来五年中国软件开发行业将发生哪些变化，普通程序员现在应如何准备？",
  "当定制开发成本下降，哪些 SaaS 企业最先受到冲击？",
  "时间的本质是什么？",
];
function Create({ parent, branch, onCreate }) {
  const [question, Q] = useState(""),
    [context, C] = useState(""),
    [more, M] = useState(!!parent),
    [mins, T] = useState(60),
    [custom, K] = useState(false),
    [offline, O] = useState(parent?.offline || false),
    [busy, B] = useState(false);
  const ref = useRef();
  const [dataFiles, addFile] = useState({});
  const [useCases, U] = useState(false),
    [parallel, Parallel] = useState(false),
    [diagnostics, D] = useState(true);
  const [enabled, enable] = useState(null),
    [peer, P] = useState(""),
    [fresh, F] = useState(false);
  const [selection, setModel] = useState(parent?.selection || "");
  return (
    <>
      <form
        className="compose card"
        onSubmit={async (e) => {
          e.preventDefault();
          B(true);
          try {
            await onCreate({
              question,

              independent: fresh,
              dataFiles: Object.values(dataFiles).filter((x) =>
                context.includes(x.name + "\n" + x.content),
              ),
              parallel,
              diagnostics,
              useCases,
              peer,

              selection,
              context,
              minutes: Number(mins),
              offline,
              parent: parent?.id,
              branch,
            });
          } finally {
            B(false);
          }
        }}
      >
        {parent ? (
          <h3>
            {parent.question} · {branch || "整个课题"}
          </h3>
        ) : (
          <textarea
            ref={ref}
            className="question"
            required
            value={question}
            onChange={(e) => Q(e.target.value)}
            placeholder="想深入研究什么问题？"
          />
        )}
        <div className="method">
          <small>
            Pi 自主研究 · 按需委派，共享时长，独立会话单独计费
            {enabled === false
              ? " · 隔离计算未配置"
              : enabled
                ? " · 隔离计算已启用"
                : ""}
          </small>
        </div>
        {more && (
          <div className="supp">
            {parent && (
              <label>
                <input
                  type="checkbox"

                  checked={fresh}
                  onChange={(e) => F(e.target.checked)}
                />{" "}
                独立重做，只继承问题、资料和用户补充
              </label>
            )}
            <div className="method">
              协作模型{" "}
              <Model
                value={peer}
                onChange={P}
                label="协作模型"
                fallback="跟随主模型"
              />
            </div>
            <label>
              <input
                type="checkbox"
                checked={parallel}
                onChange={(e) => Parallel(e.target.checked)}
              />{" "}
              同时开启一个独立 Pi
              会话，使用协作模型并额外消耗额度。主会话结束时一同停止
            </label>
            <label>
              <input
                type="checkbox"
                checked={diagnostics}
                onChange={(e) => D(e.target.checked)}
              />{" "}
              对参数文件和 Python 常量做隔离复算与扰动
            </label>
            <label>
              <input
                type="checkbox"
                checked={useCases}
                onChange={(e) => U(e.target.checked)}
              />{" "}
              允许主会话查阅已共享的复核案例（内容可发送至所选模型）
            </label>
            <textarea
              placeholder="研究目标、范围、限制、参考链接或原始资料…"
              value={context}
              onChange={(e) => C(e.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={offline}
                onChange={(e) => O(e.target.checked)}
              />{" "}
              仅使用给定资料，关闭联网工具
            </label>
          </div>
        )}
        <div className="tools">
          <button
            type="button"
            onClick={() => M(!more)}
            className={more ? "sel" : ""}
          >
            <SlidersHorizontal />
            研究要求{context ? " •" : ""}
          </button>
          <Attach
            append={(text, file) => {
              if (file && /^[\p{L}\d_ .-]+\.(json|csv|tsv)$/u.test(file.name))
                addFile((x) => ({ ...x, [file.name]: file }));
              M(true);
              C((c) => c + text);
            }}
          />
          <span className="grow" />
          <Model value={selection} onChange={setModel} capabilities={enable} />
          <Clock3 />
          <select
            aria-label="研究时长"
            value={custom ? "custom" : mins}
            onChange={(e) => {
              K(e.target.value === "custom");
              if (e.target.value !== "custom") T(e.target.value);
            }}
          >
            {[15, 30, 60, 120].map((m) => (
              <option key={m} value={m}>
                {m} 分钟
              </option>
            ))}
            <option value="custom">自定义</option>
          </select>
          {custom && (
            <>
              <input
                className="num"
                type="number"
                min="0.01"
                step="any"
                required
                value={mins}
                onChange={(e) => T(e.target.value)}
              />
              分钟
            </>
          )}
          <button className="primary" disabled={busy}>
            {parent ? "继续研究" : "开始研究"}
            <ArrowUpRight />
          </button>
        </div>
      </form>
      {!parent && (
        <div className="examples">
          <span>试试</span>
          {["程序员的未来", "SaaS 商业模式", "时间的本质"].map((x, i) => (
            <button
              key={x}
              onClick={() => {
                Q(topics[i]);
                ref.current.focus();
              }}
            >
              {x}
              <ArrowUpRight />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
function List({ items }) {
  const [search, S] = useState(""),
    [state, F] = useState("");
  const list = items.filter(
    (x) =>
      (!state || x.state === state) &&
      (x.question + x.answer).toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <header className="listbar">
        <h2>
          研究记录 <small>{items.length}</small>
        </h2>
        <div className="find">
          <Search />
          <input
            placeholder="搜索课题或结论"
            value={search}
            onChange={(e) => S(e.target.value)}
          />
        </div>
        <select
          aria-label="筛选状态"
          value={state}
          onChange={(e) => F(e.target.value)}
        >
          <option value="">全部状态</option>
          {[...new Set(items.map((x) => x.state))].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </header>
      <div className="card list">
        {!list.length && (
          <div className="empty">
            <BookOpen />
            <h3>{items.length ? "没有匹配的研究" : "还没有研究记录"}</h3>
            {items.length
              ? "试试其他关键词或筛选条件"
              : "开始研究后，可以在这里查看进展、结论与来源。"}
          </div>
        )}
        {list.map((t) => (
          <a className="row" key={t.id} href={"#" + t.id}>
            <div className="fileIcon">
              <FileText />
            </div>
            <div className="grow">
              <h3>{t.question}</h3>
              <div className="sub">
                {t.operation ||
                  latest(t.nodes).find((n) => n.state === "进行中")?.title ||
                  t.branch ||
                  "整个课题"}{" "}
                {t.verification && " · " + t.verification} · {when(t.updated)} ·{" "}
                {latest(t.sources).length} 份资料
              </div>
              {t.answer && <p className="clip">{t.answer}</p>}
            </div>
            <Status t={t} />
            <ChevronRight />
          </a>
        ))}
      </div>
    </>
  );
}
export { Create, List };
