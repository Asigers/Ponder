import { splitReport } from "../shared/report.js";
import React from "react";
import { ArrowRight, X } from "lucide-react";
import { latest, when, safe } from "./shared.jsx";
import gfm from "remark-gfm";
import Markdown from "react-markdown";
import { ReactFlow, Background, Controls, MarkerType } from "@xyflow/react";
import dagre from "@dagrejs/dagre";
function Graph({ t, pick, selected }) {
  const nodes = latest(t.nodes);
  const g = new dagre.graphlib.Graph()
    .setGraph({ rankdir: "TB", ranksep: 65, nodesep: 28 })
    .setDefaultEdgeLabel(() => ({}));
  const edges = [];
  for (const n of nodes) g.setNode(n.id, { width: 205, height: 100 });
  for (const n of nodes)
    for (const id of n.from)
      if (g.hasNode(id)) {
        g.setEdge(id, n.id);
        edges.push({
          id: id + "-" + n.id,
          source: id,
          target: n.id,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: "#709985", strokeWidth: 1.5 },
        });
      }
  dagre.layout(g);
  if (!nodes.length)
    return <div className="empty">尚无已发布的研究方向，请查看实时动态。</div>;
  return (
    <div className="graph">
      <ReactFlow
        key={nodes.length}
        nodes={nodes.map((n) => ({
          id: n.id,
          position: { x: g.node(n.id).x - 103, y: g.node(n.id).y - 50 },
          data: {
            label: (
              <>
                <small>{n.state}</small>
                <strong>{n.title}</strong>
              </>
            ),
          },
          className: "branch " + n.state + (selected === n.id ? " chosen" : ""),
        }))}
        edges={edges}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        onNodeClick={(_, node) => pick(node.id)}
        minZoom={0.15}
        maxZoom={1.4}
      >
        <Background color="#cbd6ce" gap={19} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
function Feed({ t }) {
  return (
    <div className="feed">
      {t.events.toReversed().map((x, i) => (
        <details key={t.events.length - i}>
          <summary className={x.error ? "error" : ""}>
            <small>{new Date(x.time).toLocaleTimeString("zh-CN")}</small>
            {x.title.split(" · {")[0].replace(/ · .*\/work\//, " · ")}
          </summary>
          {safe(x.url) && (
            <a href={x.url} target="_blank" rel="noreferrer">
              打开原文 ↗
            </a>
          )}
          <pre>
            {x.request} {x.detail}
          </pre>
        </details>
      ))}
    </div>
  );
}
function Paper({ body, pick }) {
  const { main, appendix } = splitReport(body);
  return (
    <>
      <Article body={main} pick={pick} />
      {appendix && (
        <details className="appendix">
          <summary>查看原报告附录 · 来源与判断索引</summary>
          <Article body={appendix} pick={pick} prefix="appendix" />
        </details>
      )}
    </>
  );
}
function Article({ body, pick, prefix = "sec" }) {
  const sections = body
    .replace(/<a id="([\w-]+)"><\/a>/g, "")
    .split(/(?=^## )/m);
  return (
    <article>
      {sections.length > 1 && (
        <div className="chapters">
          {sections.slice(1).map((x, i) => (
            <button
              key={i}
              onClick={() =>
                document
                  .getElementById(prefix + (i + 1))
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              {x.split("\n")[0].slice(3)}
            </button>
          ))}
        </div>
      )}
      {sections.map((x, i) => (
        <div key={i} id={prefix + i}>
          <Markdown
            remarkPlugins={[gfm]}
            components={{
              img: ({ alt }) => <span>{alt}</span>,
              a: ({ href, children }) =>
                href?.startsWith("#") ? (
                  <button className="cite" onClick={() => pick(href.slice(1))}>
                    {children}
                  </button>
                ) : (
                  <a href={href} target="_blank" rel="noreferrer">
                    {children}
                  </a>
                ),
            }}
          >
            {x}
          </Markdown>
        </div>
      ))}
    </article>
  );
}
function Detail({ t, id, pick, fork }) {
  const n = latest(t.nodes).find((x) => x.id === id),
    s = latest(t.sources).find((x) => x.id === id);
  const calculation = t.calculations?.find((k) => k.id === id);
  const cs = latest(t.claims),
    versions = t.claims.filter((x) => x.id === id).reverse();
  const predictions = t.predictions.filter((p) => p.id === id).reverse();
  const links = (ids) =>
    ids.map((k) => (
      <button key={k} className="cite" onClick={() => pick(k)}>
        {k}
      </button>
    ));
  return (
    <div className="detail">
      <header>
        <b>
          {id} ·{" "}
          {calculation
            ? "计算记录"
            : n
              ? "研究方向"
              : s
                ? "证据原文"
                : predictions.length
                  ? "预测记录"
                  : "观点演化"}
        </b>
        <button onClick={() => pick("")}>
          <X />
        </button>
      </header>
      {calculation && (
        <>
          <pre>{calculation.command}</pre>
          <pre>{calculation.output}</pre>
        </>
      )}
      {n && (
        <>
          <h3>{n.title}</h3>
          <strong>{n.state}</strong>
          <p>{n.why}</p>
          <p>{n.result}</p>上游 {links(n.from)}
          <p />
          <button className="outline" onClick={() => fork(id + " " + n.title)}>
            从此分支继续
            <ArrowRight />
          </button>
          {t.nodes
            .filter((x) => x.id === id)
            .map((x) => (
              <p key={x.time}>
                {when(x.time)} · {x.state} · {x.result || x.why}
              </p>
            ))}
        </>
      )}
      {s && (
        <>
          <h3>{s.title}</h3>
          {s.url === "用户资料" ? (
            s.url
          ) : (
            <a href={s.url} target="_blank" rel="noreferrer">
              打开来源 ↗
            </a>
          )}
          <p>
            发布 {s.date}
            <br />
            获取 {s.at ? when(s.at) : "未知"}
            <br />
            原始来源 {s.origin}
          </p>
          <blockquote>{s.quote}</blockquote>
          {s.location} · {s.verified ? "文本匹配" : "原文未匹配"}
          <p>{s.summary}</p>
          {s.version > 1 && (
            <details>
              <summary>来源修订记录</summary>
              {t.sources
                .filter((x) => x.id === s.id)
                .map((x) => (
                  <div key={x.version}>
                    <small>
                      v{x.version} · {when(x.time)}
                    </small>
                    <blockquote>{x.quote}</blockquote>
                    {x.url}
                  </div>
                ))}
            </details>
          )}
          {t.events
            .filter((e) => e.time === s.at && e.web)
            .map((e) => (
              <details key={e.time}>
                <summary>抓取时的正文</summary>
                <pre>{e.detail}</pre>
              </details>
            ))}
        </>
      )}
      {predictions.map((p) => (
        <section key={p.version}>
          <small>
            v{p.version} · {when(p.time)}
          </small>
          <h3>{p.text}</h3>
          <p>
            {p.metric} · {p.base}
          </p>
          <p>
            {p.due} 验证 · {p.rule}
          </p>
          关联判断 {links([p.claim])}
          <a href="#reviews">查看预测复核 ↗</a>
        </section>
      ))}
      {versions.map((c) => (
        <section key={c.version}>
          <small>
            v{c.version} · {when(c.time)} · {c.state}
          </small>
          <h3>{c.text}</h3>
          <p>{c.change}</p>
          <b>推导依据</b>
          {links(c.support)}
          <p>{c.basis}</p>
          <b>反证与竞争解释</b>
          {links(c.against)}
          {!!c.calculations?.length && (
            <>
              <h4>关联计算</h4>
              {links(c.calculations)}
            </>
          )}
          <p>{c.challenge}</p>
          <b>成立边界</b>
          <p>{c.limit}</p>方向 {links([c.node])} 前提 {links(c.depends)}
          <hr />
        </section>
      ))}
      <h3>关联观点</h3>
      {cs
        .filter(
          (c) =>
            c.node === id ||
            [...c.depends, ...c.support, ...c.against].includes(id),
        )
        .map((c) => (
          <button className="line" key={c.id} onClick={() => pick(c.id)}>
            {c.id} {c.text}
          </button>
        ))}
    </div>
  );
}
export { Graph, Feed, Paper, Detail };
