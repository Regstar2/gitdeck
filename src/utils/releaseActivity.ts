import type { RepoInsight } from "../types/github";

const day = 86400000;
type History = Pick<RepoInsight, "repo" | "releaseRows" | "releaseHistoryComplete" | "releasesError">;

export function releaseActivity(names: string[], insights: History[], days: number, kind: string, now: number) {
  const start = (Math.floor(now / day) - days + 1) * day;
  const byName = new Map(insights.map(i => [i.repo.toLowerCase(), i]));
  const bins = Array<number>(days).fill(0);
  function summarize(times: number[]) {
    times.sort((a, b) => b - a);
    const latest = times[0] ?? null;
    return {
      count: times.length, latest,
      age: latest === null ? null : Math.floor((now - latest) / day),
      interval: times.length < 2 ? null : (latest - times[times.length - 1]) / day / (times.length - 1),
    };
  }
  const all: number[] = [];
  const rows = names.map(name => {
    const source = byName.get(name.toLowerCase());
    const releases = source?.releaseRows;
    const times = (releases ?? []).filter(r =>
      r.published >= start && r.published <= now &&
      (kind === "all" || r.prerelease === (kind === "pre"))
    ).map(r => r.published);
    for (const time of times) {
      all.push(time);
      bins[Math.floor((time - start) / day)]++;
    }
    const partial = source?.releaseHistoryComplete === false;
    return { name, partial, denied: source?.releasesError === "denied",
      empty: releases?.length === 0 && !partial,
      stats: releases ? summarize(times) : null };
  });
  return { rows, partial: rows.some(r => !r.stats || r.partial),
    total: rows.some(r => r.stats) ? summarize(all) : null,
    chart: bins.map((count, i) => ({ date: new Date(start + i * day).toISOString().slice(0, 10), count })) };
}
