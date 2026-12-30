import { firstDay, range } from "./history";
import { day, utc } from "./recovery";
import { cell } from "./rankingCsv";

export const metrics = ["stars", "forks", "views", "clones", "downloads", "commits"] as const;
export type Metric = typeof metrics[number];
export type Sample = {
  value: number;
  at: string | null;
  partial?: boolean;
  revised?: boolean;
  start?: string;
};
export type Series = Map<string, Sample>;

export function selection(params: URLSearchParams, allowed: string[], today: string) {
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const metric = params.get("metric") as Metric;
  const id = params.get("id");
  try { range([], from, to); } catch { return null; }
  if (!metrics.includes(metric) || from < firstDay(today) || to > today ||
      !allowed.length || (id !== null && !allowed.includes(id))) return null;
  const days = (Date.parse(to) - Date.parse(from)) / day + 1;
  const prior = utc(Date.parse(from) - days * day);
  return { from, to, metric, ids: id === null ? allowed : [id],
    prior: prior >= firstDay(today) ? prior : null };
}

export function report(metric: Metric, sources: Series[], from: string, to: string, prior: string | null) {
  range([], from, to);
  const gauge = metric === "stars" || metric === "forks";
  const counter = metric === "downloads";
  const span = (Date.parse(to) - Date.parse(from)) / day + 1;
  const resolution = span <= 31 ? "daily" : span <= 120 ? "weekly" : "monthly";
  function combine(date: string) {
    const samples = sources.map(s => s.get(date)).filter((s): s is Sample => !!s);
    const starts = samples.map(s => s.start?.slice(0, 10));
    const valid = samples.length === sources.length && samples.length > 0 &&
      (!counter || starts.every(start => start && start === starts[0] && start >= from));
    const times = samples.flatMap(s => s.at ? [s.at] : []).sort();
    return { date, at: times.at(-1) ?? null, first: valid ? samples.map(s => s.start ?? s.at ?? "").sort()[0] : null,
      value: valid ? samples.reduce((sum, s) => sum + s.value, 0) : null,
      partial: samples.some(s => s.partial), revised: samples.some(s => s.revised) };
  }
  type Point = ReturnType<typeof combine>;
  function summarize(points: Point[]) {
    const known = points.filter(p => p.value !== null);
    const first = known[0];
    const last = known.at(-1);
    const missing = points.filter(p => p.value === null).map(p => p.date);
    const partial = !!missing.length || points.some(p => p.partial);
    return { from: points[0].date, to: points.at(-1)!.date,
      value: !last ? null : gauge ? last.value : known.reduce((sum, p) => sum + p.value!, 0),
      net: gauge && known.length > 1 ? last!.value! - first.value! : null,
      start: first?.first ?? null, end: last?.at ?? null,
      latest: points.flatMap(p => p.at ? [p.at] : []).sort().at(-1) ?? null,
      covered: known.length, days: points.length, missing, partial, revised: points.some(p => p.revised) };
  }
  const days = (start: string) => Array.from({ length: span }, (_, i) => combine(utc(Date.parse(start) + i * day)));
  const current = days(from);
  const groups = new Map<string, Point[]>();
  for (const point of current) {
    const time = Date.parse(point.date);
    const key = resolution === "monthly" ? point.date.slice(0, 7) : resolution === "weekly"
      ? utc(time - (new Date(time).getUTCDay() + 6) % 7 * day) : point.date;
    const group = groups.get(key) ?? [];
    group.push(point);
    groups.set(key, group);
  }
  const total = summarize(current);
  const previous = prior && !counter ? summarize(days(prior)) : null;
  const difference = previous && !previous.partial && !total.partial &&
    previous.value !== null && total.value !== null ? total.value - previous.value : null;
  return { metric, resolution, total, difference, previous, rows: Array.from(groups.values(), summarize) };
}

export type Report = ReturnType<typeof report> & { ids: string[] };

export function historyCsv(data: Report) {
  const lines = ["repository_ids,metric,unit,resolution,from_utc,to_utc,value,net,interval_start,interval_end,latest_observation,covered_days,days,missing_days,status,revised"];
  for (const r of data.rows) {
    lines.push([data.ids.join("|"), data.metric, "count", data.resolution, r.from, r.to, r.value, r.net,
      r.start, r.end, r.latest, r.covered, r.days, r.missing.join("|"),
      r.value === null ? "missing" : r.partial ? "partial" : "complete", String(r.revised)].map(cell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
