import type { GhRepo, RepoInsight, TrafficPoint } from "../types/github";

function valid(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

function series(points?: TrafficPoint[]) {
  const values = new Map<string, number>();
  for (const point of Array.isArray(points) ? points : []) {
    const time = Date.parse(point?.timestamp);
    if (Number.isFinite(time) && valid(point?.count)) {
      values.set(new Date(time).toISOString().slice(0, 10), point.count);
    }
  }
  return values;
}

export function traffic(repos: GhRepo[], insights: RepoInsight[], generatedAt: string) {
  const byName = new Map(insights.map(i => [i.repo.toLowerCase(), i]));
  const names = new Map(repos.map(r => [r.nameWithOwner.toLowerCase(), r.nameWithOwner]));
  const rows = [...names].map(([key, name]) => {
    const i = byName.get(key);
    return {
      name,
      views: { count: i?.viewsCount, uniques: i?.viewsUniques, error: i?.viewsError, days: series(i?.viewDays) },
      clones: { count: i?.clonesCount, uniques: i?.clonesUniques, error: i?.clonesError, days: series(i?.cloneDays) },
    };
  });
  const end = Date.parse(generatedAt);
  const dates = Number.isFinite(end) ? Array.from({ length: 14 }, (_, i) =>
    new Date(end - (13 - i) * 86400000).toISOString().slice(0, 10)) : [];
  function summarize(key: "views" | "clones") {
    const metrics = rows.map(row => row[key]);
    function sum(values: unknown[]) {
      const known = values.filter(valid);
      return { reporting: known.length, total: known.length ? known.reduce((a, b) => a + b, 0) : null };
    }
    const daily = dates.map(date => ({ date, ...sum(metrics.map(m => m.days.get(date))) }));
    return {
      key, daily, ...sum(metrics.map(m => m.count)),
      denied: metrics.filter(m => m.error === "denied").length,
      peak: Math.max(1, ...daily.map(d => d.total ?? 0)),
    };
  }
  return { rows, metrics: [summarize("views"), summarize("clones")] };
}