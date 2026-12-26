import React, { useEffect, useState, useRef } from "react";
import {
  Plus,
  History,
  Compass,
  PanelLeft,
  ChartNoAxesCombined,
  X,
} from "lucide-react";
import { active } from "./shared.jsx";
import { Create, List } from "./Home.jsx";
import { Workspace } from "./Workspace.jsx";
import { Forecasts } from "./Forecasts.jsx";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "./styles.css";
function Logo() {
  return (
    <svg width="33" height="33" viewBox="-22 -22 44 44">
      {Array.from({ length: 10 }, (_, i) => (
        <ellipse
          key={i}
          rx="8"
          ry="15"
          cy="-5"
          transform={"rotate(" + i * 36 + ")"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
      ))}
    </svg>
  );
}
function Ripple() {
  return (
    <svg className="ripple" viewBox="0 0 460 205" fill="none">
      {Array.from({ length: 40 }, (_, i) => (
        <ellipse
          key={i}
          cx={243 + i * 1.9}
          cy={118 - i * 0.7}
          rx={20 + i * 4.2}
          ry={6 + i * 1.45}
          transform={"rotate(" + (-38 + i * 1.45) + " 265 100)"}
          stroke="currentColor"
          strokeWidth=".65"
        />
      ))}
    </svg>
  );
}
async function request(id = "", body) {
  const r = await fetch(
    "/api" + (id ? "/" + id : ""),
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function App() {
  const [route, R] = useState(location.hash.slice(1) || "home"),
    [items, L] = useState([]),
    [task, D] = useState(null),
    [error, Err] = useState(""),
    [collapsed, C] = useState(false);
  const detail = route.length === 36;
  const seq = useRef(0);
  async function load() {
    const n = ++seq.current;
    try {
      const [items, task] = await Promise.all([
        request(),
        detail ? request(route) : null,
      ]);
      if (n === seq.current) {
        L(items);
        D(task);
      }
    } catch (e) {
      Err(e.message);
    }
  }
  useEffect(() => {
    const change = () => {
      R(location.hash.slice(1) || "home");
      scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    const s = new EventSource("/api/events");
    s.onopen = () => {
      Err("");
      load();
    };
    s.onmessage = load;
    s.onerror = () => Err("连接中断，正在重连");
    load();
    return () => s.close();
  }, [route]);
  async function act(id, b) {
    try {
      const x = await request(id, b);
      if (!id) location.hash = x.id;
      else await load();
    } catch (e) {
      Err(e.message);
      throw e;
    }
  }
  const create = (b) => act("", b);
  const running = items.filter(active);
  return (
    <div className={collapsed ? "app narrow" : "app"}>
      <nav>
        <a href="#home" className="brand">
          <Logo />
          <span>Ponder</span>
        </a>
        <a
          className="primary new"
          href="#home"
          onClick={() =>
            setTimeout(() => document.querySelector(".question")?.focus(), 100)
          }
        >
          <Plus />
          <span>新建研究</span>
        </a>
        {[
          [Compass, "home", "研究首页"],
          [History, "history", "历史记录"],
          [ChartNoAxesCombined, "reviews", "预测复核"],
        ].map(([Icon, k, label]) => (
          <a
            key={k}
            className={route === k ? "sel" : ""}
            href={"#" + k}
            title={label}
          >
            <Icon />
            <span>{label}</span>
          </a>
        ))}
        <div className="recents">
          <small>最近研究</small>
          {items.slice(0, 7).map((x) => (
            <a
              className={x.id === route ? "sel" : ""}
              key={x.id}
              href={"#" + x.id}
            >
              <span className="clip">{x.question}</span>
            </a>
          ))}
        </div>
        <footer>
          <Logo />
          <span>Pi · 本地工作区</span>
        </footer>
      </nav>
      <main>
        <div className="top">
          <button aria-label="切换边栏" onClick={() => C(!collapsed)}>
            <PanelLeft />
          </button>
          <span>
            工作区　/　
            {detail
              ? "研究工作台"
              : route === "reviews"
                ? "预测复核"
                : route === "history"
                  ? "历史记录"
                  : "研究首页"}
          </span>
          <div className="grow" />
          <span className="online">{running.length} 项研究进行中</span>
        </div>
        {error && (
          <button className="warning" onClick={() => Err("")}>
            {error}
            <X />
          </button>
        )}
        <div className={detail ? "wide" : "wrap"}>
          {detail ? (
            task?.id === route && (
              <Workspace
                key={route + (task.displayId || "")}
                t={task}
                act={act}
                onCreate={create}
              />
            )
          ) : route === "reviews" ? (
            <Forecasts items={items} act={act} />
          ) : (
            <>
              {route === "home" ? (
                <>
                  <section className="hero">
                    <Ripple />
                    <small>PONDER　/　RESEARCH</small>
                    <h1>今天想研究什么？</h1>
                    <p>提出问题，跟踪研究路径，回看每个判断的依据。</p>
                  </section>
                  <Create onCreate={create} />
                </>
              ) : (
                <h1>历史记录</h1>
              )}
              <List
                items={
                  route === "home"
                    ? [...running, ...items.filter((x) => !active(x))]
                    : items
                }
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
