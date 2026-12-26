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
    if (r.method === "POST" && r.path.includes("/chat/completions"))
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
      ms = p.messages;
    const evidence = ms
      .map((m, i) => {
        const s = JSON.stringify(m.content);
        const start = s.indexOf("639247");
        if (start === -1 && !s.includes("工作区观测")) return null;
        return {
          i,
          role: m.role,
          chars: s.length,
          fromEnd: start < 0 ? null : s.length - start,
          markers: [
            "工作区观测",
            "决策对照",
            "7200000",
            "3600000",
            "10800000",
            "639247",
            "1503247",
            "894000",
            "0.294853",
            "C16",
          ].filter((k) => s.includes(k)),
          fragment: start < 0 ? null : s.slice(start - 90, start + 130),
        };
      })
      .filter(Boolean);
    emit({
      event: "sent",
      id: d.id,
      bytes: raw.length,
      model: p.model,
      count: ms.length,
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
