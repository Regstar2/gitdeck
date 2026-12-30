import type { Observation } from "./history";

export const day = 86400000;
export const utc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export type Source = "snapshot" | "views" | "clones" | "activity";
export interface Work {
  pending: string[];
  gaps: { id: string; from: string; to: string; source: Source; expired: boolean }[];
  intervals: { id: string; from: string; to: string; change: number }[];
  events?: { id: string; from: string; to: string; commits: Record<string, number[]>; tickets: Record<string, number[]> }[];
  failures: number;
}
export function plan(ids: string[]): Work {
  return { pending: ids.flatMap(id => ["snapshot:", "views:", "clones:"].map(prefix => prefix + id)),
    gaps: [], intervals: [], failures: 0 };
}

export function observe(work: Work, id: string, rows: Observation[], today: string) {
  const prior = rows.filter(row => row.date < today);
  const last = prior.at(-1);
  if (!last) return;
  const start = Date.parse(last.date) + day;
  const end = Date.parse(today);
  if (start >= end) return;
  if (work.gaps.some(g => g.id === id && g.source === "snapshot" && g.to === utc(end - day))) return;
  work.gaps.push({ id, from: utc(start), to: utc(end - day), source: "snapshot", expired: true });
  work.pending.push("activity:" + id);
  const current = rows.find(row => row.date === today);
  if (last.stars != null && current?.stars != null)
    work.intervals.push({ id, from: last.date, to: today, change: current.stars - last.stars });
}

export function missingTraffic(work: Work, id: string, source: "views" | "clones",
    daily: { date: string; count: number | null }[], today: string) {
  work.gaps = work.gaps.filter(g => g.id !== id || g.source !== source ||
    !daily.length || g.to < daily[0].date || g.from > daily[daily.length - 1].date);
  for (const row of daily) {
    if (row.count !== null) continue;
    const expired = Date.parse(row.date) < Date.parse(today) - 13 * day;
    const last = work.gaps.at(-1);
    if (last?.source === source && last.id === id && last.expired === expired &&
        Date.parse(last.to) + day === Date.parse(row.date)) last.to = row.date;
    else work.gaps.push({ id, source, from: row.date, to: row.date, expired });
  }
}
