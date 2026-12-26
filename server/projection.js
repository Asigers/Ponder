// Preserve every tool call, result id, error, user message and recent exchange.
// Only the transient Pi request is altered. Files and session entries stay intact.
export function project(messages, focus, budget = 60000) {
  const out = messages.slice();
  if (!focus) return out;
  const calls = new Map();
  for (const m of messages)
    if (m.role === "assistant" && Array.isArray(m.content))
      for (const c of m.content) if (c.type === "toolCall") calls.set(c.id, c);
  const candidates = [];
  let size = 0;
  for (const [i, m] of messages.entries()) {
    if (
      m.role !== "toolResult" ||
      m.isError ||
      !Array.isArray(m.content) ||
      m.content.some((x) => x.type !== "text")
    )
      continue;
    const text = m.content.map((x) => x.text).join("\n");
    size += text.length;
    if (
      i >= messages.length - 6 ||
      text.length < 1300 ||
      ![
        "read",
        "web_search",
        "fetch_content",
        "get_search_content",
        "grep",
        "source_check",
      ].includes(m.toolName)
    )
      continue;
    const call = calls.get(m.toolCallId);
    if (!call) continue;
    const source = focus.files?.[call.arguments?.url] || call.arguments?.path;
    const relevant = focus.refs?.some(
      (x) => x && ((source && source === x) || text.includes(x)),
    );
    candidates.push({ i, m, text, source, relevant });
  }
  for (const { i, m, text, source, relevant } of candidates.sort(
    (a, b) => Number(a.relevant) - Number(b.relevant) || a.i - b.i,
  )) {
    if (size <= budget) break;
    const excerpt = text.slice(0, relevant ? 1250 : 350);
    const value = JSON.stringify({
      归档摘要: m.toolName,
      原件: source,
      会话结果: m.toolCallId,
      原长度: text.length,
      开头: excerpt,
      末尾: text.slice(-200),
    });
    if (value.length >= text.length) continue;
    out[i] = { ...m, content: [{ type: "text", text: value }] };
    size -= text.length - value.length;
  }
  return out;
}
export function prioritize(data) {
  const { 决策对照, 支持变动, 语义绑定, 隔离复算, ...rest } = data;
  // Drop redundant raw variations only when that experiment has a decision table.
  const residual = 隔离复算?.filter(
    (s) =>
      !决策对照?.some((d) => d.来源?.[1] === s.id && d.同一行相反排序?.length),
  );
  return { ...rest, 隔离复算: residual, 决策对照, 支持变动, 语义绑定 };
}
