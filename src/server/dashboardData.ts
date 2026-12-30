import { connectivity, generation, remember } from "./offlineCache";
import { recover, type Recovery } from "./recovery";
import { trackedRead, runCollection, checkScope, budget } from "./syncBudget";
import { withAnalytics } from "./analyticsRoute";
import { currentSession, memoize } from "./analyticsSession";
import type { GhIssue, GhPullRequest, GhRepo } from "../types/github";
import { getActive as getActiveAccount } from "./accountStore";
import { AuthRequiredError } from "./githubClient";
import { getProviderForAccount } from "./providers/registry";
import type { Account, OwnersOutcome, Provider } from "./providers/types";
import { attachHistory, recordSnapshots, collectionSummary, snapshotKey } from "./snapshots";
import { measureProviderCall } from "./providerDiagnostics";

export type ReposResult =
  | { ok: true; repos: GhRepo[]; owners: string[]; fetchedAt: string }
  | { ok: false; error: string; needsAuth?: true };

export type IssuesResult =
  | { ok: true; incomplete?: boolean; issues: GhIssue[]; owners: string[]; fetchedAt: string }
  | { ok: false; error: string; needsAuth?: true };

export type PullRequestsResult =
  | { ok: true; incomplete?: boolean; pullRequests: GhPullRequest[]; owners: string[]; fetchedAt: string }
  | { ok: false; error: string; needsAuth?: true };

const TTL_MS = 5 * 60 * 1000;

function authFail(): { ok: false; error: string; needsAuth: true } {
  return { ok: false, error: "authentication required", needsAuth: true };
}

function genericFail(error: unknown): { ok: false; error: string } {
  return { ok: false, error: (error as Error).message || String(error) };
}

async function resolveActive(): Promise<{ account: Account; provider: Provider } | null> {
  const session = currentSession();
  if (session) return session;
  const account = await getActiveAccount();
  if (!account) return null;
  const provider = await getProviderForAccount(account);
  return { account, provider };
}

const ownersStore = memoize<OwnersOutcome>(TTL_MS, async (): Promise<OwnersOutcome> => {
  const active = await resolveActive();
  if (!active) return authFail();
  return measureProviderCall("owners", () => active.provider.listOwners(active.account));
});

function saveSummary(repos: GhRepo[], at: string, epoch: number) {
  const session = currentSession();
  if (!session) return;
  try {
    checkScope();
    remember(session.account, session.provider, session.principal, repos, at, epoch);
  } catch {
    // Offline storage is optional and cannot break live reads.
  }
}

const reposStore = memoize<ReposResult>(TTL_MS, async (): Promise<ReposResult> => {
  const epoch = generation(currentSession()?.account?.id ?? "");
  const ownersResult = await ownersStore.get(false);
  if (!ownersResult.ok) return ownersResult.needsAuth ? authFail() : { ok: false, error: ownersResult.error };
  try {
    const active = await resolveActive();
    if (!active) return authFail();
    const { value: repos, incomplete } = await trackedRead(() =>
      measureProviderCall("repos", () => active.provider.listRepos(active.account, ownersResult.owners)));
    if (incomplete && connectivity(active.account.id) !== "online") return genericFail(new Error("Incomplete repository collection"));
    const fetchedAt = new Date().toISOString();
    try {
      await recordSnapshots(repos, fetchedAt);
    } catch {
      // A failed refresh must not hide previously committed observations.
    }
    try {
      await attachHistory(repos);
    } catch {
      // Snapshot/history is best-effort.
    }
    if (!incomplete) saveSummary(repos, fetchedAt, epoch);
    return { ok: true, repos, owners: ownersResult.owners, fetchedAt };
  } catch (error: unknown) {
    if (error instanceof AuthRequiredError) return authFail();
    return genericFail(error);
  }
});

const issuesStore = memoize<IssuesResult>(TTL_MS, async (): Promise<IssuesResult> => {
  const ownersResult = await ownersStore.get(false);
  if (!ownersResult.ok) return ownersResult.needsAuth ? authFail() : { ok: false, error: ownersResult.error };
  try {
    const active = await resolveActive();
    if (!active) return authFail();
    const { value: issues, incomplete } = await trackedRead(() => measureProviderCall("issues", () => active.provider.listIssues(active.account, ownersResult.owners)));
    return { ok: true, ...(incomplete ? { incomplete } : {}), issues, owners: ownersResult.owners, fetchedAt: new Date().toISOString() };
  } catch (error: unknown) {
    if (error instanceof AuthRequiredError) return authFail();
    return genericFail(error);
  }
});

const pullRequestsStore = memoize<PullRequestsResult>(TTL_MS, async (): Promise<PullRequestsResult> => {
  const ownersResult = await ownersStore.get(false);
  if (!ownersResult.ok) return ownersResult.needsAuth ? authFail() : { ok: false, error: ownersResult.error };
  try {
    const active = await resolveActive();
    if (!active) return authFail();
    const { value: pullRequests, incomplete } = await trackedRead(() => measureProviderCall("pullRequests", () => active.provider.listPullRequests(active.account, ownersResult.owners)));
    return { ok: true, ...(incomplete ? { incomplete } : {}), pullRequests, owners: ownersResult.owners, fetchedAt: new Date().toISOString() };
  } catch (error: unknown) {
    if (error instanceof AuthRequiredError) return authFail();
    return genericFail(error);
  }
});

export function getReposCached(forceFresh: boolean): Promise<ReposResult> {
  if (forceFresh) ownersStore.invalidate();
  return withAnalytics(() => reposStore.get(forceFresh || connectivity(currentSession()?.account?.id ?? "") !== "online"));
}

export function getIssuesCached(forceFresh: boolean): Promise<IssuesResult> {
  if (forceFresh) ownersStore.invalidate();
  return withAnalytics(() => issuesStore.get(forceFresh));
}

export function getPullRequestsCached(forceFresh: boolean): Promise<PullRequestsResult> {
  if (forceFresh) ownersStore.invalidate();
  return withAnalytics(() => pullRequestsStore.get(forceFresh));
}

export function invalidateDataCache(): void {
  ownersStore.invalidate();
  reposStore.invalidate();
  issuesStore.invalidate();
  pullRequestsStore.invalidate();
}

// Only IDs resolved through the active provider can enter the scoped history.
export function collectDailySnapshots(ids: readonly (string | number)[], signal = new AbortController().signal, recovery?: Recovery) {
  const keys = new Set(ids.map(id => "id:" + id));
  const requested = keys.size;
  if (!keys.size || ids.length > 100) throw new RangeError("Select 1 to 100 repositories");
  return withAnalytics(() => runCollection(signal, async () => {
    const active = currentSession();
    if (!active) throw new Error("Cannot verify account");
    try {
      const epoch = generation(active.account.id);
      const owners = await ownersStore.get(false);
      if (!owners.ok) return collectionSummary(keys.size, keys.size);
      const { value: repos, incomplete } = await trackedRead(() =>
        measureProviderCall("repos", () => active.provider.listRepos(active.account, owners.owners)));
      checkScope();
      const observedAt = new Date().toISOString();
      if (!incomplete) saveSummary(repos, observedAt, epoch);
      const selected = repos.filter(repo => keys.delete(snapshotKey(repo)));
      if (recovery) return await recover(selected, observedAt, recovery);
      return await recordSnapshots(selected, observedAt, keys.size);
    } catch {
      return collectionSummary(requested, requested);
    }
  }));
}

export function syncStatus() {
  return withAnalytics(async () => budget().status());
}
