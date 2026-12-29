import { recordTraffic, readTrafficHistory } from "./trafficHistory";
import { range } from "../utils/history";
import { inventory } from "../utils/downloadHistory";
import { recordDownloads } from "./downloadHistory";
import { withAnalytics } from "./analyticsRoute";
import { AccountChanged, memoize } from "./analyticsSession";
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

function timed<T>(result: T) {
  return { result, time: new Date().toISOString() };
}

async function fetchInsightForRepo(repo: GhRepo, issues: GhIssue[], includeClones: boolean): Promise<RepoInsight> {
  const [{ result: views, time }, { releases, observedAt }, security, cloneResponse] = await Promise.all([
    metricRequest(ghApiJson(`/repos/${repo.nameWithOwner}/traffic/views`)).then(timed),
    metricRequest(restApiPaginate<ReleaseInput>(`/repos/${repo.nameWithOwner}/releases?per_page=100`))
      .then(releases => ({ releases, observedAt: new Date().toISOString() })),
    fetchRepoSecuritySummary(repo.nameWithOwner).catch(() => ({ totalOpen: 0, unavailable: true })),
    includeClones ? metricRequest(ghApiJson(`/repos/${repo.nameWithOwner}/traffic/clones`)).then(timed) : null,
  ]);
  const clones = cloneResponse?.result;
  try {
    await recordTraffic(repo, {
      views: views.ok ? { points: (views.data as { views?: unknown } | null)?.views, observedAt: time } : undefined,
      clones: cloneResponse && clones?.ok
        ? { points: (clones.data as { clones?: unknown } | null)?.clones, observedAt: cloneResponse.time } : undefined,
    });
  } catch (error) {
    if (error instanceof AccountChanged) throw error;
    console.warn("Could not save traffic history");
  }
  const stats = releases.ok ? downloads(releases.data) : null;
  try {
    await recordDownloads(repo, inventory(stats, observedAt));
  } catch (error) {
    if (error instanceof AccountChanged) throw error;
    console.warn("Could not save release download history");
  }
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
const insightsStore = memoize(INSIGHTS_TTL_MS, buildRepoInsights);
let generation = 0;
export function invalidateInsights() {
  generation++;
  insightsStore.invalidate();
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
  return withAnalytics(() => insightsStore.get(forceFresh));
}

export async function handleRepoInsights(req: IncomingMessage, res: ServerResponse, u: URL): Promise<void> {
  const version = generation;
  const account = await getActive();
  if (!account || account.providerKind !== "github") {
    return sendJsonCacheable(req, res, account ? 403 : 401, { ok: false, error: "GitHub account required" });
  }
  const fresh = u.searchParams.get("fresh") === "1";
  const requestedRepos = new Set(u.searchParams.getAll("repo").filter(Boolean));
  if (u.searchParams.get("history") === "traffic") {
    const from = u.searchParams.get("from") ?? "";
    const to = u.searchParams.get("to") ?? "";
    try {
      range([], from, to);
      if (requestedRepos.size !== 1 || to > new Date().toISOString().slice(0, 10)) throw new RangeError();
    } catch {
      return sendJsonCacheable(req, res, 400, { ok: false, error: "Invalid repository or UTC range" });
    }
    const result = await withAnalytics(async () => {
      const repos = await getReposCached(false);
      if (!repos.ok) return repos;
      const repo = repos.repos.find(item => requestedRepos.has(item.nameWithOwner));
      if (!repo) return null;
      return { ok: true, history: await readTrafficHistory(repo, from, to) };
    });
    if (version !== generation) return sendJsonCacheable(req, res, 409, { ok: false, error: "Account changed" });
    return sendJsonCacheable(req, res, result ? (result.ok ? 200 : 500) : 404, result ?? { ok: false });
  }
  const payload = requestedRepos.size
    ? await buildRepoInsights(fresh, requestedRepos)
    : await getRepoInsightsCached(fresh);
  if (version !== generation) return sendJsonCacheable(req, res, 409, { ok: false, error: "Account changed" });
  sendJsonCacheable(req, res, payload.ok ? 200 : 500, payload);
}
