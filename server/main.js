import { join } from "node:path";
import { files } from "./workspace.js";
import { available } from "./compute.js";
import { catalog } from "./pi.js";
import http from "node:http";
import fs from "node:fs";
import { engine } from "./engine.js";
import { requestUrl, readerReport, exportReport } from "./domain.js";
const port = Number(process.env.PORT || 4321),
  clients = new Set();
const app = engine(process.env.PONDER_DIR || ".ponder", (id) => {
  for (const res of clients) res.write("data: " + id + "\n\n");
});
const timer = setInterval(app.tick, 250);
const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host;
    if (
      !["127.0.0.1:" + port, "localhost:" + port].includes(host) ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    )
      throw Error("仅允许本机同源请求");
    const url = new URL(req.url, "http://" + host);
    const [_, route, id, op] = url.pathname.split("/");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (route !== "api") {
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (
        !/^(index.html|assets\/[\w.-]+)$/.test(file) ||
        !fs.existsSync("dist/" + file)
      ) {
        res.writeHead(404);
        return res.end();
      }
      res.setHeader(
        "Content-Type",
        file.endsWith("html")
          ? "text/html"
          : file.endsWith(".js")
            ? "text/javascript"
            : "text/css",
      );
      return fs.createReadStream("dist/" + file).pipe(res);
    }
    res.setHeader("Cache-Control", "no-store");
    if (id === "models") {
      res.setHeader("Content-Type", "application/json");
      return res.end(
        JSON.stringify({ ...(await catalog()), compute: available }),
      );
    }
    if (id === "events") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      clients.add(res);
      res.write(": connected\n\n");
      req.on("close", () => clients.delete(res));
      return;
    }
    const raw = app.tasks.get(id);
    const t = raw && app.view(raw);
    if (id && !t) throw Error("未找到研究");
    if (op === "artifact" && t?.adaptive) {
      const name = url.searchParams.get("name"),
        work = app.work(raw);
      if (!files(work).some((f) => f.name === name)) throw Error("文件不可用");
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        "attachment; filename*=UTF-8''" +
          encodeURIComponent(name.split("/").at(-1)),
      );
      return res.end(fs.readFileSync(join(work, name)));
    }
    if (op === "export") {
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="ponder-' + id + '.md"',
      );
      return res.end(
        url.searchParams.has("full") ? exportReport(t) : readerReport(t),
      );
    }
    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST") {
      if (req.headers["content-type"] !== "application/json")
        throw Error("需要 JSON");
      const chunks = [];
      let n = 0;
      for await (const c of req) {
        n += c.length;
        if (n > 8e6) throw Error("资料超过 8MB");
        chunks.push(c);
      }
      const b = JSON.parse(Buffer.concat(chunks));
      if (b.selection !== undefined || b.peer || b.judge) {
        const { models, defaultModel } = await catalog();
        b.selection = b.selection || defaultModel;
        if (
          !b.selection ||
          [b.selection, b.peer, b.judge].some((x) => x && !models.includes(x))
        )
          throw Error("所选模型不可用，请刷新模型列表或检查 Pi 授权");
      }
      if (t) await app.action(raw, b);
      else b.mode = "adaptive";
      return res.end(JSON.stringify({ id: t?.id || app.create(b).id }));
    }
    if (t) {
      const events = t.events.map((e) => ({
        ...e,
        url: e.web ? requestUrl(t.events, e) : undefined,
      }));
      const candidates = t.members?.slice(0, 2).map((m) => ({
        id: m.id,
        label: m.label || m.role,
        report: app.tasks.get(m.id).report,
      }));
      return res.end(
        JSON.stringify({
          ...t,
          ...app.detail(raw),
          candidates,
          packet: undefined,
          events,
        }),
      );
    }
    res.end(
      JSON.stringify(
        [...app.tasks.values()]
          .filter((x) => !x.owner && !x.host)
          .map(app.view)
          .map(
            ({
              worlds,
              worldHistory,
              revision,
              revisionLog,
              lineage,
              modelObservations,
              points,
              stress,
              observations,
              probes,
              cases,
              caseIndex,
              calculations,
              replays,
              library,
              packet,
              events,
              history,
              reports,
              baseline,
              report,
              context,
              ...x
            }) => x,
          )
          .sort((a, b) => b.updated - a.updated),
      ),
    );
  } catch (e) {
    res.writeHead(400);
    res.end(JSON.stringify({ error: e.message }));
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log("Ponder http://127.0.0.1:" + port),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    clearInterval(timer);
    app.shutdown();
    process.exit();
  });
