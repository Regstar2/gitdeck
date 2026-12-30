import type { GhRepo } from "../types/github";
import { report, selection, type Series } from "../utils/historyReport";
import { day, utc, type Work } from "../utils/recovery";
import { assertCurrent } from "./analyticsSession";
import { readDownloadHistory } from "./downloadHistory";
import { sendJson } from "./http";
import type { RouteContext } from "./router";
import { loadSnapshots } from "./snapshots";
import { readTrafficHistory } from "./trafficHistory";

export async function historyReport({ res, url }: RouteContext, allowed: string[], events: Work["events"]) {
  const today = utc(Date.now());
  const query = selection(url.searchParams, allowed, today);
  if (!query) return sendJson(res, 400, { ok: false, error: "Invalid history selection" });
  const { metric, from, to, ids, prior } = query;
  const result = await readMetric(metric, ids, events, from, to, prior, today);
  sendJson(res, 200, { ok: true, ids, ...result });
}

export async function readMetric(metric: import("../utils/historyReport").Metric, ids: string[],
    events: Work["events"], from: string, to: string, prior: string | null, today: string) {
  const start = prior ?? from;
  const history = metric === "stars" || metric === "forks" ? await loadSnapshots(today) : {};
  const sources: Series[] = [];
  for (const id of ids) {
    assertCurrent();
    const repo = { id } as GhRepo;
    const series: Series = new Map();
    sources.push(series);
    if (metric === "stars" || metric === "forks") {
      for (const row of history["id:" + id] ?? []) {
        const sample = row.metrics?.[metric];
        const value = sample ? sample.value : row[metric];
        if (value !== null) series.set(row.date, { value, at: sample ? sample.observedAt : row.observedAt,
          partial: sample?.status !== "recorded" });
      }
    } else if (metric === "views" || metric === "clones") {
      const traffic = await readTrafficHistory(repo, start, to);
      for (const row of traffic[metric].daily) {
        if (row.count !== null) series.set(row.date, { value: row.count, at: row.observedAt,
          partial: row.partial, revised: row.revised });
      }
    } else if (metric === "commits") {
      for (const event of events ?? []) {
        if (event.id !== id) continue;
        for (let ms = Math.max(Date.parse(event.from), Date.parse(start));
          ms <= Math.min(Date.parse(to), Date.parse(event.to)); ms += day) {
          const date = utc(ms);
          series.set(date, { value: event.commits[date]?.[0] ?? 0, at: null });
        }
      }
    } else {
      const data = await readDownloadHistory([repo], from, to);
      for (const interval of data.repositories[0].intervals) {
        if (!interval.from || interval.observedIncrease === null) continue;
        const date = interval.observedAt.slice(0, 10);
        const old = series.get(date);
        series.set(date, { value: (old?.value ?? 0) + interval.observedIncrease,
          at: interval.observedAt, start: old?.start ?? interval.from,
          partial: old?.partial || interval.from.slice(0, 10) !== utc(Date.parse(date) - day) || interval.compared !== interval.candidates });
      }
    }
  }
  assertCurrent();
  return report(metric, sources, from, to, prior);
}
