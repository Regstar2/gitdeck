import { firstDay, range } from "./history";

export type Metric = "views" | "clones";
export interface Bucket {
  date: string;
  count: number;
  uniques: number;
  observedAt: string;
  partial: boolean;
  revised?: boolean;
}

export function buckets(input: unknown, observedAt: string): Bucket[] {
  const today = observedAt.slice(0, 10);
  const start = firstDay(today);
  if (!Array.isArray(input)) return [];
  const rows: Bucket[] = [];
  for (const point of input) {
    if (typeof point?.timestamp !== "string" ||
        !/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(point.timestamp) ||
        !Number.isFinite(Date.parse(point.timestamp)) ||
        !Number.isSafeInteger(point.count) || point.count < 0 ||
        !Number.isSafeInteger(point.uniques) || point.uniques < 0 || point.uniques > point.count) continue;
    const date = new Date(point.timestamp).toISOString().slice(0, 10);
    if (date >= start && date <= today) {
      rows.push({ date, count: point.count, uniques: point.uniques, observedAt, partial: date === today });
    }
  }
  return rows;
}

export function mergeBuckets(previous: Bucket[], incoming: Bucket[], today: string) {
  const start = firstDay(today);
  const days = new Map<string, Bucket>();
  for (const row of [...previous, ...incoming]) {
    if (row.date >= start && row.date <= today && (days.get(row.date)?.observedAt ?? "") <= row.observedAt) {
      const old = days.get(row.date);
      const revised = old && (old.revised || old.count !== row.count || old.uniques !== row.uniques);
      days.set(row.date, revised ? { ...row, revised: true } : row);
    }
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function series(rows: Bucket[], from: string, to: string, today: string) {
  range([], from, to);
  const byDay = new Map(rows.map(row => [row.date, row]));
  const cutoff = Date.parse(today) - 13 * 86400000;
  const daily = [];
  const known: Bucket[] = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10);
    const row = byDay.get(date);
    if (row) known.push(row);
    daily.push(row ?? { date, count: null, uniques: null, observedAt: null,
      gap: time < cutoff ? "outside-window" : "unknown" });
  }
  return {
    daily, earliest: known[0]?.date ?? null, latest: known.at(-1)?.date ?? null,
    missing: daily.length - known.length, partial: known.filter(row => row.partial).length,
    total: known.length ? known.reduce((sum, row) => sum + row.count, 0) : null,
  };
}
