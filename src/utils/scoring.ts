import type { RepoInsight, RepoCIHealth } from "../types/github";

export const defaults = {
  base: 78, open: 3, stale: 8, idle: 4, old: 12, missing: 10, security: 3,
  active: 10, stars: 1, forks: 1, lifetime: 1, downloads: 1, ci: 0,
};
export type Weights = typeof defaults;
export type Factor = keyof Weights;
export const factors = Object.keys(defaults) as Factor[];
export const storageKey = "gitdeck.scoring.v1";
export const initial = { weights: defaults, ignorePlans: true };
export type Settings = typeof initial;

export function parseSettings(raw: string | null): Settings {
  try {
    const data = JSON.parse(raw ?? "null");
    const weights = { ...defaults };
    for (const key of factors) {
      const n = data?.weights?.[key];
      if (Number.isInteger(n) && n >= 0 && n <= 100) weights[key] = n;
    }
    return { weights, ignorePlans: data?.ignorePlans !== false };
  } catch { return initial; }
}

export function calculate(r: RepoInsight, settings: Settings, ci?: RepoCIHealth) {
  const w = settings.weights;
  const planned = settings.ignorePlans ? r.plannedCount ?? 0 : 0;
  const stalePlans = settings.ignorePlans ? r.stalePlannedCount ?? 0 : 0;
  const popular = (r.viewsCount ?? 0) > 150;
  const runs = ci ? ci.successCount + ci.failureCount : 0;
  const age = r.releaseAge ?? (r.latestReleasePublishedAt
    ? Math.floor((Date.now() - Date.parse(r.latestReleasePublishedAt)) / 86400000) : 0);
  const points: Weights = {
    base: w.base,
    open: -Math.min(18, Math.max(0, r.issueCount - planned) * w.open),
    stale: -Math.min(24, Math.max(0, r.staleIssueCount - stalePlans) * w.stale),
    idle: -Math.min(20, Math.max(0, Math.floor((r.daysSincePush - 14) / 7)) * w.idle),
    old: popular && age > 120 ? -w.old : 0,
    missing: popular && r.releaseCount === 0 ? -w.missing : 0,
    security: -Math.min(18, r.securityAlertsCount * w.security),
    active: r.daysSincePush <= 7 ? w.active : 0,
    stars: Math.min(8, Math.max(0, r.starsDelta ?? 0) * w.stars),
    forks: Math.min(4, Math.max(0, r.forksDelta ?? 0) * w.forks),
    lifetime: Math.min(6, Math.floor(Math.log10(1 + (r.totalDownloads ?? 0))) * w.lifetime),
    downloads: Math.min(10, Math.floor((r.recentDownloads ?? 0) / 25) * w.downloads),
    ci: ci && runs ? Math.round(w.ci * (ci.successCount - ci.failureCount) / runs) : 0,
  };
  const raw = factors.reduce((sum, k) => sum + points[k], 0);
  const healthScore = Math.min(100, Math.max(0, raw));
  const healthLabel: RepoInsight["healthLabel"] = healthScore >= 80 ? "strong" : healthScore >= 55 ? "watch" : "risky";
  return { points, raw, healthScore, healthLabel, planned, runs };
}
