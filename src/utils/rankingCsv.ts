import type { Observation } from "./ranking";

type Row = Observation & { name: string };
type Window = { kind: string; start?: string; end?: string; observed: string };

export function cell(value: string | number | null) {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (!value) return "";
  const safe = /^[\s\p{C}]*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function rankingCsv<T extends Row>(rows: T[], metric: string, period: Window,
  trend?: (row: T) => { start: string; end: string; delta: number } | undefined) {
  const lines = ["provider,repository,metric,value,unit,period,period_start,period_end,observed_at,status"];
  for (const row of rows) {
    function append(key: string, value: number | null, kind: string, start = "", end = "", partial = false) {
      const status = !Number.isFinite(value) ? "unavailable" : partial ? "partial" : "complete";
      lines.push(["github", row.name, key, value, "count", kind, start, end, period.observed, status]
        .map(cell).join(","));
    }
    append(metric, row.value, period.kind, period.start, period.end, row.partial);
    if (trend) {
      const change = trend(row);
      append(metric + "_change", change?.delta ?? null, "history", change?.start, change?.end);
    }
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
