// Only check complete, literal arithmetic. Never evaluate model text as code.
function value(expr) {
  const tokens = expr.match(/\d+(?:\.\d+)?|[()+*/%-]/g) || [];
  if (tokens.join("") !== expr || tokens.length > 150) return;
  let i = 0;
  function factor() {
    if (tokens[i] === "-") {
      i++;
      return -factor();
    }
    let n;
    if (tokens[i] === "(") {
      i++;
      n = sum();
      if (tokens[i++] !== ")") return NaN;
    } else n = Number(tokens[i++]);
    if (tokens[i] === "%") {
      i++;
      n /= 100;
    }
    return n;
  }
  function product() {
    let n = factor();
    while (["*", "/"].includes(tokens[i]))
      n = tokens[i++] === "*" ? n * factor() : n / factor();
    return n;
  }
  function sum() {
    let n = product();
    while (["+", "-"].includes(tokens[i]))
      n = tokens[i++] === "+" ? n + product() : n - product();
    return n;
  }
  const n = sum();
  if (i === tokens.length && Number.isFinite(n)) return n;
}
export function arithmetic(report = "") {
  const out = [];
  const plain = report
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/\*\*|__|\\[()]/g, "")
    .replace(/(?<=\d)\{,\}(?=\d{3}(?!\d))/g, "")
    .replaceAll("×", "*")
    .replaceAll("÷", "/")
    .replace(/[−–]/g, "-")
    .replaceAll("＝", "=")
    .replaceAll("％", "%")
    .replaceAll("（", "(")
    .replaceAll("）", ")");
  for (const m of plain.matchAll(/[\d.()+*/% \t=-]+/g)) {
    const expr = m[0].trim().replace(/[ \t]/g, "").replace(/\.$/, "");
    if (!expr.includes("=") || !/[+*/-]/.test(expr) || expr.length > 512)
      continue;
    const before = plain[m.index - 1] || "",
      after = plain[m.index + m[0].length] || "";
    if (
      (/[a-zA-Z_^]/.test(before) && !expr.startsWith("=")) ||
      /[a-zA-Z^]/.test(after)
    )
      continue;
    if (
      /\d,$/.test(plain.slice(Math.max(0, m.index - 2), m.index)) ||
      /^,\d/.test(plain.slice(m.index + m[0].length, m.index + m[0].length + 2))
    )
      continue;
    const sides = expr.replace(/^=/, "").split("=");
    for (let i = 1; i < sides.length; i++) {
      const left = sides[i - 1],
        right = sides[i];
      if (!/[+*/-]/.test(left) || !/^[-]?\d+(?:\.\d+)?%?$/.test(right))
        continue;
      const expected = value(left),
        actual = value(right);
      if (expected === undefined || actual === undefined) continue;
      const digits = right.replace("%", "").split(".")[1]?.length || 0;
      const tolerance = (0.5 * 10 ** -digits) / (right.endsWith("%") ? 100 : 1);
      if (
        Math.abs(expected - actual) >
        Math.max(tolerance, 1e-10 * Math.abs(expected))
      )
        out.push({
          expression: left + "=" + right,
          computed: Number(expected.toPrecision(12)),
        });
    }
  }
  return out;
}
