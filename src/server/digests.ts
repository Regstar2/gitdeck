import { mapWithConcurrency } from "../utils/mapWithConcurrency";
import { verifyPublication } from "./analyticsRoute";
import { assertCurrent, historyPath, sessionState } from "./analyticsSession";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DailyRepoDigest, GhIssue, GhRepo } from "../types/github";
import { buildDailyDigestEntries, buildDailyDigestRecord, buildPeriodDigestEntries, type DailyDigestRecord, type DigestPeriod } from "../utils/digests";
import { DATA_DIR, DIGESTS_PATH } from "./config";
import { getIssuesCached, getReposCached } from "./dashboardData";
import { sendJsonCacheable } from "./http";
import { fetchRepoSecuritySummary } from "./securityAlerts";
import { maybeGenerateOpenAIDigest } from "./openaiDigest";

const MAX_DIGEST_DAYS = 120;

const state = sessionState<{ loaded?: Promise<DailyDigestRecord[]>; writing?: Promise<void> }>(() => ({}));

function loadDigests(): Promise<DailyDigestRecord[]> {
  const entry = state.get();
  return entry.loaded ??= readFile(historyPath(DIGESTS_PATH), "utf-8")
    .then(raw => JSON.parse(raw) as DailyDigestRecord[])
    .catch(() => ([]));
}

async function saveDigests(): Promise<void> {
  const entry = state.get();
  const records = await loadDigests();
  const write = async () => {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(historyPath(DIGESTS_PATH), JSON.stringify(records));
  };
  entry.writing = (entry.writing ?? Promise.resolve()).then(write, write);
  await entry.writing;
}

export async function recordDailyDigest(repos: GhRepo[], issues: GhIssue[]): Promise<void> {
  const activeRepos = repos.filter((repo) => !repo.isArchived);
  const digests = await loadDigests();
  const securityEntries = await mapWithConcurrency(activeRepos, 4, async (repo) => {
    try {
      const summary = await fetchRepoSecuritySummary(repo.nameWithOwner);
      return [repo.nameWithOwner, summary] as const;
    } catch {
      return [repo.nameWithOwner, { dependabotOpen: 0, codeScanningOpen: 0, totalOpen: 0, latestUpdatedAt: null, unavailable: true }] as const;
    }
  });
  await verifyPublication();
  assertCurrent();
  const today = buildDailyDigestRecord(activeRepos, issues, Date.now(), new Map(securityEntries.map(([repo, summary]) => [repo, {
    securityAlertsCount: summary.totalOpen,
    securityAlertsUnavailable: summary.unavailable,
  }])));
  const existing = digests.find((entry) => entry.date === today.date);
  if (existing) {
    Object.assign(existing, today);
  } else {
    digests.push(today);
    digests.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    if (digests.length > MAX_DIGEST_DAYS) digests.splice(0, digests.length - MAX_DIGEST_DAYS);
  }
  await saveDigests();
}

function parsePeriod(value: string | null): DigestPeriod {
  if (value === "week" || value === "month") return value;
  return "day";
}

export async function handleDailyDigests(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const records = await loadDigests();
  const today = new Date().toISOString().slice(0, 10);

  // Building a digest can fan out into security API requests for every active
  // repository. Do it only when the digest view is explicitly requested, never
  // as a side effect of loading ordinary dashboard data.
  if (records[records.length - 1]?.date !== today) {
    const [repos, issues] = await Promise.all([getReposCached(false), getIssuesCached(false)]);
    if (repos.ok && issues.ok) await recordDailyDigest(repos.repos, issues.issues);
  }

  const latest = records[records.length - 1];
  if (latest && !latest.ai) {
    try {
      latest.ai = await maybeGenerateOpenAIDigest(latest);
      await saveDigests();
    } catch {
      // AI enrichment is optional and should never break digest delivery.
    }
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  const period = parsePeriod(url.searchParams.get("period"));
  const digests = buildPeriodDigestEntries(records, period);
  sendJsonCacheable(req, res, 200, {
    ok: true,
    period,
    generatedAt: digests[0]?.date ?? "",
    digests,
  });
}

export async function getLatestRepoDigest(repo: string): Promise<DailyRepoDigest | null> {
  const records = await loadDigests();
  const entries = buildDailyDigestEntries(records);
  const latest = entries[0];
  if (!latest) return null;
  const repoDigest = latest.repos.find((entry) => entry.repo === repo);
  if (!repoDigest) return null;
  if (!repoDigest.ai) {
    try {
      repoDigest.ai = await maybeGenerateOpenAIDigest(repoDigest);
    } catch {
      repoDigest.ai = null;
    }
  }
  return repoDigest;
}
