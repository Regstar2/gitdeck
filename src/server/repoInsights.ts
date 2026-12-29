import { getActive } from "./accountStore";
import { metricRequest } from "./metricRequest";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { GhIssue, GhRepo, RepoInsight, TrafficPoint } from "../types/github";
import { buildRepoInsight } from "../utils/insights";
import { fetchRepoSecuritySummary } from "./securityAlerts";
import { getIssuesCached, getReposCached } from "./dashboardData";
import { ghApiJson, restApiPaginate } from "./githubClient";
import { sendJsonCacheable } from "./http";

import { downloads, windowTotal, type ReleaseInput } from "../utils/downloads";

async function fetchInsightForRepo(repo: GhRepo, issues: GhIssue[], includeClones: boolean): Promise<RepoInsight> {
  const [views, releases, security, clones] = await Promise.all([
    metricRequest(ghApiJson(`/repos/${repo.nameWithOwner}/traffic/views`)),
    metricRequest(restApiPaginate<ReleaseInput>(`/repos/${repo.nameWithOwner}/releases?per_page=100`)),
    fetchRepoSecuritySummary(repo.nameWithOwner).catch(() => ({ totalOpen: 0, unavailable: true })),
    includeClones ? metricRequest(ghApiJson(`/repos/${repo.nameWithOwner}/traffic/clones`)) : null,
  ]);
  const stats = releases.ok ? downloads(releases.data) : null;
  const totalDownloads = stats?.total ?? null;
  const recentDownloads = stats && totalDownloads !== null ? windowTotal(stats.releases, 30) : null;
  const latestReleasePublishedAt = stats?.releases.length
    ? new Date(stats.releases[0].published).toISOString() : null;

  const viewData = views.ok ? (views.data as { count?: number; uniques?: number; views?: TrafficPoint[] } | null) : null;

  const insight = buildRepoInsight({
    viewsError: views.ok ? null : views.error,
    releasesError: releases.ok ? null : releases.error,
    repo,
    issues,
    viewsCount: viewData?.count ?? null,
    viewsUniques: viewData?.uniques ?? null,
    releaseCount: stats && totalDownloads !== null ? stats.releases.length : null,
    totalDownloads,
    recentDownloads,
    latestReleasePublishedAt,
    securityAlertsCount: security.totalOpen,
    securityAlertsUnavailable: security.unavailable,
  });
  const cloneData = clones?.ok
    ? clones.data as { count?: number; uniques?: number; clones?: TrafficPoint[] } | null : null;
  return {
    ...insight, releaseRows: stats?.releases, releaseHistoryComplete: stats?.historyComplete,
    viewDays: viewData?.views, cloneDays: cloneData?.clones,
    clonesCount: cloneData?.count ?? null, clonesUniques: cloneData?.uniques ?? null,
    clonesError: clones && !clones.ok ? clones.error : null,
  };
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function run() {
    while (index < items.length) {
      const currentIndex = index++;
      results[currentIndex] = await worker(items[currentIndex]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => run()));
  return results;
}

const INSIGHTS_TTL_MS = 15 * 60 * 1000;
let insightsCache: { value: { ok: true; generatedAt: string; insights: RepoInsight[] }; expiresAt: number } | null = null;
let inflight: Promise<{ ok: true; generatedAt: string; insights: RepoInsight[] } | { ok: false; error: string }> | null = null;

let generation = 0;
export function invalidateInsights() {
  generation++;
  insightsCache = null;
  inflight = null;
}

async function buildRepoInsights(forceFresh: boolean, requestedRepos?: Set<string>) {
  const [repos, issues] = await Promise.all([getReposCached(forceFresh), getIssuesCached(forceFresh)]);
  if (!repos.ok) return repos;
  if (!issues.ok) return issues;

  const activeRepos = repos.repos.filter((repo) => !repo.isArchived && (!requestedRepos || requestedRepos.has(repo.nameWithOwner)));
  const insights = await mapWithConcurrency(activeRepos, 6, async (repo) => fetchInsightForRepo(repo, issues.issues, !requestedRepos));
  return {
    ok: true as const,
    generatedAt: new Date().toISOString(),
    insights: insights.sort((a, b) => a.healthScore - b.healthScore || b.issueCount - a.issueCount || a.repo.localeCompare(b.repo)),
  };
}

export async function getRepoInsightsCached(forceFresh: boolean) {
  if (!forceFresh && insightsCache && insightsCache.expiresAt > Date.now()) return insightsCache.value;
  if (inflight) return inflight;

  const version = generation;
  inflight = buildRepoInsights(forceFresh).then((result) => {
    if (version === generation && result.ok) insightsCache = { value: result, expiresAt: Date.now() + INSIGHTS_TTL_MS };
    return result;
  }).finally(() => {
    if (version === generation) inflight = null;
  });

  return inflight;
}

export async function handleRepoInsights(req: IncomingMessage, res: ServerResponse, u: URL): Promise<void> {
  const version = generation;
  const account = await getActive();
  if (!account || account.providerKind !== "github") {
    return sendJsonCacheable(req, res, account ? 403 : 401, { ok: false, error: "GitHub account required" });
  }
  const fresh = u.searchParams.get("fresh") === "1";
  const requestedRepos = new Set(u.searchParams.getAll("repo").filter(Boolean));
  const payload = requestedRepos.size
    ? await buildRepoInsights(fresh, requestedRepos)
    : await getRepoInsightsCached(fresh);
  if (version !== generation) return sendJsonCacheable(req, res, 409, { ok: false, error: "Account changed" });
  sendJsonCacheable(req, res, payload.ok ? 200 : 500, payload);
}
