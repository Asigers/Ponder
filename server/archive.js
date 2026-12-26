import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { Agent, EnvHttpProxyAgent, fetch } from "undici";
import { load } from "cheerio";
import fs from "node:fs";
import { join } from "node:path";
import { digest } from "./workspace.js";
const proxy =
  process.env.HTTPS_PROXY || process.env.https_proxy
    ? new EnvHttpProxyAgent()
    : null;
export async function publicURL(input) {
  const u = new URL(input);
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.port
  )
    throw Error("仅允许公开 HTTP(S) 网页");
  const ips = await lookup(u.hostname.replace(/^\[|\]$/g, ""), { all: true });
  if (
    !ips.length ||
    ips.some((x) => ipaddr.process(x.address).range() !== "unicast")
  )
    throw Error("非公开地址");
  return ips.find((x) => x.family === 4) || ips[0];
}
export async function download(url, signal) {
  let u = new URL(url);
  for (let n = 0; n <= 6; n++) {
    const ip = await publicURL(u);
    const dispatcher =
      proxy ||
      new Agent({
        connect: {
          lookup: (_h, opts, cb) =>
            opts.all ? cb(null, [ip]) : cb(null, ip.address, ip.family),
        },
      });
    try {
      const r = await fetch(u, {
        dispatcher,
        redirect: "manual",
        signal,
        headers: { "user-agent": "Ponder/1.0 research reader" },
      });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
        await r.body?.cancel();
        u = new URL(r.headers.get("location"), u);
        continue;
      }
      if (!r.ok) {
        await r.body?.cancel();
        throw Error("HTTP " + r.status);
      }
      const chunks = [];
      let bytes = 0;
      for await (const b of r.body) {
        bytes += b.length;
        if (bytes > 50000000) throw Error("原件超过50MB");
        chunks.push(b);
      }
      return {
        bytes: Buffer.concat(chunks),
        type: r.headers.get("content-type") || "",
        finalURL: u.href,
      };
    } finally {
      if (!proxy) await dispatcher.close();
    }
  }
  throw Error("重定向过多");
}
export async function extract(bytes, type) {
  if (bytes.subarray(0, 5).toString() === "%PDF-") {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const job = getDocument({
      data: new Uint8Array(bytes),
      isEvalSupported: false,
      useSystemFonts: true,
      verbosity: 0,
    });
    try {
      const pdf = await job.promise,
        pages = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const p = await pdf.getPage(n),
          content = await p.getTextContent();
        pages.push(
          "【PDF " +
            n +
            "】\n" +
            content.items
              .map((x) => (x.str || "") + (x.hasEOL ? "\n" : ""))
              .join(""),
        );
        p.cleanup();
      }
      return { ext: "pdf", text: pages.join("\n\n"), pages: pages.length };
    } finally {
      await job.destroy();
    }
  }
  const raw = new TextDecoder(
    type.match(/charset=([\w-]+)/i)?.[1] || "utf-8",
  ).decode(bytes);
  if (/html/i.test(type) || /^\s*<(?:html|!doctype)/i.test(raw)) {
    const $ = load(raw);
    $("script,style,noscript,template,svg").remove();
    $("tr").each((_, e) => {
      $(e).after("\n");
    });
    $("td,th").each((_, e) => {
      $(e).after("\t");
    });
    $("p,br,li,h1,h2,h3,section,div").each((_, e) => {
      $(e).after("\n");
    });
    const text = $("body")
      .text()
      .split(/\n+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x, i) => "【¶" + (i + 1) + "】 " + x)
      .join("\n");
    return { ext: "html", text, title: $("title").text().trim() };
  }
  if (raw.includes("\0")) throw Error("无法提取文本");
  return { ext: "bin", text: raw };
}
export function accessWall({ ext, title, text }) {
  if (ext !== "html" || text.length > 3000) return false;
  return (
    /^(checking your browser|just a moment[.!]*$|access denied$|security verification$)/i.test(
      title?.trim() || "",
    ) ||
    /^(?:【¶1】\s*)?(?:cookies must be enabled|checking your browser before accessing|enable javascript and cookies to continue|please verify you are human)/i.test(
      text.trim(),
    )
  );
}
export async function archive(work, url, signal) {
  const data = await download(url, signal);
  const { ext, text, pages, title } = await extract(data.bytes, data.type);
  if (!text.trim()) throw Error("无可检索正文");
  if (accessWall({ ext, title, text })) throw Error("访问验证页，未取得原文");
  const hash = digest(data.bytes),
    base = "sources/" + digest(url + hash).slice(0, 24);
  const item = {
    url,
    finalURL: data.finalURL,
    hash,
    title,
    pages,
    time: Date.now(),
    file: base + "." + ext,
    path: base + ".txt",
    length: text.length,
  };
  fs.writeFileSync(join(work, item.file), data.bytes);
  fs.writeFileSync(join(work, item.path), text);
  fs.writeFileSync(join(work, base + ".json"), JSON.stringify(item, null, 2));
  return { ...item, text };
}
