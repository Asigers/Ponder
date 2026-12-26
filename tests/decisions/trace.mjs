// Preloaded only into isolated test Pi processes. Do not persist headers or private content.
import { channel } from "node:diagnostics_channel";
import fs from "node:fs";
import { createHash } from "node:crypto";
const hash = (b) => createHash("sha256").update(b).digest("hex");
if (process.env.PONDER_ADAPTIVE === "1" && process.cwd().endsWith("/work")) {
  const data = new WeakMap();
  const emit = (row) =>
    fs.appendFileSync(
      "../wire.jsonl",
      JSON.stringify({ time: Date.now(), ...row }) + "\n",
      { mode: 0o600 },
    );
  const sub = (name, fn) =>
    channel("undici:request:" + name).subscribe((e) => {
      try {
        fn(e);
      } catch (err) {
        emit({ traceError: err.name });
      }
    });
  sub("create", ({ request: r }) => {
    if (r.method === "POST" && /chat\/completions|responses/.test(r.path))
      data.set(r, { chunks: [] });
  });
  sub("bodyChunkSent", ({ request: r, chunk }) =>
    data.get(r)?.chunks.push(Buffer.from(chunk)),
  );
  sub("bodySent", ({ request: r }) => {
    const d = data.get(r);
    if (!d) return;
    const raw = Buffer.concat(d.chunks);
    d.chunks = [];
    d.id = hash(raw);
    const p = JSON.parse(raw.toString()),
      ms = p.messages || p.input;
    if (!Array.isArray(ms)) return;
    const evidence = ms
      .map((m, i) => {
        const s = JSON.stringify(m.content ?? m.output ?? "");
        const start = s.indexOf("639247");
        if (start === -1 && !s.includes("工作区观测")) return null;
        return {
          i,
          role: m.role,
          chars: s.length,
          fromEnd: start < 0 ? null : s.length - start,
          markers: [
            "工作区观测",
            "同一总体均值下的条件预测",
            "失效路径",
            "条件不足的候选规则",
            "可执行比较",
            "跨计算口径",
            "模型分歧",
            "会话模型",
            "决策对照",
            "7200000",
            "3600000",
            "10800000",
            "639247",
            "1503247",
            "894000",
            "0.294853",
            "C16",
            "支持变动",
            "语义绑定",
            "固定输入",
            "反转见证",
            "变量版本",
            "mean_exit",
            "目标对象权重",
            "0.12",
          ].filter((k) => s.includes(k)),
          fragment: start < 0 ? null : s.slice(start - 90, start + 130),
          tail:
            s.includes("语义绑定") && s.includes("639247")
              ? s.slice(
                  s.lastIndexOf("语义绑定"),
                  s.lastIndexOf("语义绑定") + 1100,
                )
              : undefined,
        };
      })
      .filter(Boolean);
    emit({
      event: "sent",
      id: d.id,
      bytes: raw.length,
      model: p.model,
      clock: JSON.stringify(ms.at(-1)?.content).match(
        /当前剩余有效研究秒数 (\d+)/,
      )?.[1],
      instructions: hash(
        JSON.stringify(
          ms.filter((m) => ["system", "developer"].includes(m.role)),
        ),
      ),
      effort: p.reasoning_effort,
      tools: p.tools?.map((t) => t.name || t.function?.name),
      witness: ms.some((m) => {
        let s = JSON.stringify(m.content ?? m.output ?? "");
        return (
          s.includes("639247") &&
          s.includes("1503247") &&
          s.includes("0.294853")
        );
      }),
      written: ms.some((m) =>
        JSON.stringify(m.tool_calls ?? m.arguments ?? "").includes("findings/"),
      ),

      count: ms.length,
      roles: ms.map((m) => m.role),
      systemHash: hash(JSON.stringify(ms.filter((m) => m.role === "system"))),
      userHash: hash(JSON.stringify(ms.filter((m) => m.role === "user"))),
      paired: ms
        .filter((m) => m.role === "tool")
        .every((m) =>
          ms.some((a) => a.tool_calls?.some((c) => c.id === m.tool_call_id)),
        ),
      compacted: ms.filter(
        (m) => m.role === "tool" && m.content?.includes?.("归档摘要"),
      ).length,
      last: ms.at(-1).role,
      evidence,
    });
  });
  sub("headers", ({ request: r, response }) => {
    let d = data.get(r);
    if (d) emit({ event: "response", id: d.id, status: response.statusCode });
  });
  sub("trailers", ({ request: r }) => {
    let d = data.get(r);
    if (d) emit({ event: "end", id: d.id });
  });
}
