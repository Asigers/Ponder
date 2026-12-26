import React from "react";
import { Paperclip, X } from "lucide-react";
const latest = (xs) => [...new Map(xs.map((x) => [x.id, x])).values()];
const when = (x) =>
  new Date(x).toLocaleString("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const date = (x) => new Date(x).toLocaleDateString("sv-SE");
const fmt = (ms) =>
  [Math.floor(ms / 36e5), Math.floor(ms / 6e4) % 60, Math.floor(ms / 1000) % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
const safe = (url) => /^https?:\/\//.test(url || "");
const active = (t) => ["研究中", "整理中"].includes(t.state);
function Status({ t }) {
  return (
    <span
      className={
        "badge " + (active(t) ? "live" : t.state === "已完成" ? "done" : "warn")
      }
    >
      {t.state}
    </span>
  );
}
function Modal({ close, title, children }) {
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="modal">
        <header>
          <h2>{title}</h2>
          <button onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
function Attach({ append }) {
  return (
    <label className="file">
      <Paperclip />
      添加资料
      <input
        type="file"
        multiple
        accept=".md,.txt,.csv,.json,.tsv"
        hidden
        onChange={async (e) => {
          const files = [...e.target.files];
          e.target.value = "";
          for (const f of files) {
            if (f.size > 2e6) {
              alert("每份文本资料上限 2MB");
              continue;
            }
            const content = await f.text();
            append("\n" + f.name + "\n" + content, { name: f.name, content });
          }
        }}
      />
    </label>
  );
}
export { latest, when, date, fmt, safe, active, Status, Modal, Attach };
