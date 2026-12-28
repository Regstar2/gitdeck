import type { GhRepo, RepoInsight } from "../types/github";

type Unit = "stars" | "forks" | "downloads" | "views" | "subscribers";
export interface Metric {
  unit: Unit;
  window: "current" | "lifetime" | "14d";
  retrievedAt: string | null;
  value: number | null;
  measured: number;
  selected: number;
  status: "empty" | "unsupported" | "failed" | "denied" | "complete" | "partial";
  stale: boolean;
}

export function analytics(repos: GhRepo[], insights: RepoInsight[], github: boolean,
  fetchedAt: string, generatedAt: string, now = Date.now()) {
  const unique = new Map(repos.map(r => [github ? r.nameWithOwner.toLowerCase() : r.nameWithOwner, r]));
  const rows = [...unique.values()];
  const byName = new Map(insights.map(i => [i.repo.toLowerCase(), i]));
  const selected = rows.length;
  function metric(unit: Unit, window: Metric["window"], read: (r: GhRepo, i?: RepoInsight) => number | null | undefined): Metric {
    const current = window === "current";
    const supported = github;
    const time = current ? fetchedAt : generatedAt;
    let measured = 0, sum = 0, denied = false;
    for (const repo of rows) {
      if (!supported) break;
      const insight = byName.get(repo.nameWithOwner.toLowerCase());
      const value = read(repo, insight);
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        measured++;
        sum += value;
      } else if ((unit === "views" && insight?.viewsError === "denied") ||
        (unit === "downloads" && insight?.releasesError === "denied")) denied = true;
    }
    return {
      unit, window, measured, selected, value: measured ? sum : null,
      retrievedAt: supported && time ? time : null,
      stale: !!measured && (!time || now - Date.parse(time) >= (current ? 5 : 15) * 60000),
      status: !selected ? "empty" : !supported ? "unsupported" : measured === selected ? "complete"
        : measured ? "partial" : denied ? "denied" : "failed",
    };
  }
  return { rows, metrics: [
    metric("stars", "current", r => r.stargazerCount),
    metric("forks", "current", r => r.forkCount),
    metric("downloads", "lifetime", (_, i) => i?.totalDownloads),
    metric("views", "14d", (_, i) => i?.viewsCount),
    metric("subscribers", "current", r => r.subscriberCount),
  ] };
}

export function netChange(rows: GhRepo[]) {
  if (!rows.length) return null;
  let start = "", end = "", stars = 0, forks = 0;
  for (const { history } of rows) {
    if (!history || history.length < 2) return null;
    const first = history[0], last = history[history.length - 1];
    if (!first.date || !last.date || first.date >= last.date ||
        (start && (start !== first.date || end !== last.date))) return null;
    if (![first.stars, last.stars, first.forks, last.forks].every(n => Number.isInteger(n) && n >= 0)) return null;
    start = first.date;
    end = last.date;
    stars += last.stars - first.stars;
    forks += last.forks - first.forks;
  }
  return { start, end, stars, forks };
}
