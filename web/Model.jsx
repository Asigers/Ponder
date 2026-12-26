import React, { useState, useEffect } from "react";
import { Cpu, RefreshCw } from "lucide-react";
export function Model({
  value,
  onChange,
  label = "研究模型",
  fallback,
  capabilities,
}) {
  const [list, setList] = useState(null),
    [error, setError] = useState("");
  async function load() {
    setError("");
    try {
      const r = await fetch("/api/models");
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      setList(data);
      capabilities?.(data.compute);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <div className="modelpicker">
      <Cpu />
      <select
        aria-label={label}
        title={value || list?.defaultModel || "Pi 默认模型"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">
          {fallback || "Pi 默认"}
          {!fallback && list?.defaultModel ? " · " + list.defaultModel : ""}
        </option>
        {value && !list?.models.includes(value) && (
          <option value={value}>
            {value}
            {list ? "（不可用）" : ""}
          </option>
        )}
        {list?.models.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <button type="button" title="刷新 Pi 模型列表" onClick={load}>
        <RefreshCw />
      </button>
      {error && <small className="error">{error}</small>}
    </div>
  );
}
