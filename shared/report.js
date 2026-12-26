// Separate only explicitly labelled evidence appendices. Preserve any later
// substantive sections, and never treat a heading in a code block as a section.
export function splitReport(body) {
  const main = [],
    appendix = [];
  let dest = main,
    fence;
  for (const line of body.split("\n")) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = null;
    }
    if (!fence && /^##?\s/.test(line)) {
      dest =
        /^## (可核查原始来源|判断索引|关联观点的证据索引|来源与定位|关键判断)\s*$/.test(
          line,
        ) && main.some((x) => x.trim())
          ? appendix
          : main;
    }
    dest.push(line);
  }
  return { main: main.join("\n").trim(), appendix: appendix.join("\n").trim() };
}
