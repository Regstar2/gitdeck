import { interpretUpstreamJson } from "../utils/upstreamResponse";
import { cacheGeneration, getEtag, peek, setEtag, swr } from "./cache";
import type {
  ApiError,
  CIHealthData,
  DailyDigestsData,
  DependentItem,
  ForkNode,
  IssuesData,
  MentionCodeItem,
  MentionIssueItem,
  NotificationsData,
  PageInfo,
  ProjectDetails,
  ProjectSummary,
  PullRequestsData,
  ReceivedStarsData,
  RepoBranch,
  RepoDetailsData,
  RepoDiscussion,
  RepoInsightsData,
  ReposData,
  RepoTrafficDetails,
  StargazerNode,
} from "../types/github";

export class AuthRequiredClientError extends Error {
  constructor(message = "authentication required") {
    super(message);
    this.name = "AuthRequiredClientError";
  }
}

let selectedSession: string | null = null;

export function selectSession(id: string | null) {
  selectedSession = id;
}

export async function fetchForSession(url: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  if (selectedSession) headers.set("X-Gitdeck-Session", selectedSession);
  const response = await fetch(url, { cache: "no-store", ...init, headers });
  const offline = response.headers.get("X-Gitdeck-Offline");
  if (offline && offline !== "online") window.dispatchEvent(new CustomEvent("gitdeck-offline", { detail: offline }));
  const actual = response.headers.get("X-Gitdeck-Session");
  if (selectedSession && ((actual && actual !== selectedSession) || response.status === 401 || response.status === 409)) {
    window.dispatchEvent(new Event("gitdeck-session-changed"));
    if (response.status !== 401) throw new DOMException("Account changed", "AbortError");
  }
  return response;
}

async function readJson<T>(url: string, init?: RequestInit, cacheKey?: string): Promise<T> {
  const version = cacheGeneration();
  const headers = new Headers(init?.headers);
  if (cacheKey) {
    const prior = getEtag(cacheKey);
    if (prior) headers.set("If-None-Match", prior);
  }
  const response = await fetchForSession(url, { ...init, headers });
  if (cacheKey && version !== cacheGeneration()) throw new DOMException("Account changed", "AbortError");
  if (response.status === 304 && cacheKey) {
    const cached = peek<T>(cacheKey);
    if (cached) return cached;
  }
  const body = interpretUpstreamJson<T | (ApiError & { needsAuth?: boolean })>("Gitdeck server", {
    status: response.status,
    statusText: response.statusText,
    contentType: response.headers.get("content-type"),
    text: await response.text(),
  });
  // A JSON error body (4xx/5xx from our API) is still parsed so `needsAuth`
  // and `error` reach the caller; anything else becomes a readable message.
  const json = body.ok ? body.data : parseJsonOrNull<T | ApiError>(body.error);
  if (json === null) throw new Error(body.ok ? "Empty response" : body.error);
  const maybeError = json as Partial<ApiError> & { needsAuth?: boolean };
  if (response.status === 401 || maybeError.needsAuth) {
    throw new AuthRequiredClientError(maybeError.error || "authentication required");
  }
  if (!response.ok || maybeError.ok === false) {
    throw new Error(maybeError.error || `Request failed: ${response.status}`);
  }
  if (cacheKey && version === cacheGeneration()) {
    const newEtag = response.headers.get("ETag");
    if (newEtag) setEtag(cacheKey, newEtag);
  }
  return json as T;
}

function parseJsonOrNull<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function withSignal(signal?: AbortSignal): RequestInit | undefined {
  return signal ? { signal } : undefined;
}

export type AuthMode = "device" | "gh-cli" | "token";

export interface AuthStatus {
  ok: true;
  authenticated: boolean;
  login: string | null;
  scope: string | null;
  clientIdConfigured: boolean;
  mode: AuthMode;
  detail?: string | null;
}

export interface DeviceFlowStart {
  ok: true;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export type DeviceFlowPoll =
  | { ok: true; status: "pending" | "throttled" | "expired" | "denied" }
  | { ok: true; status: "ok"; login: string }
  | { ok: true; status: "error"; error: string };

export function fetchAuthStatus(): Promise<AuthStatus> {
  return readJson<AuthStatus>("/api/auth/status");
}

export function startAuthFlow(): Promise<DeviceFlowStart> {
  return readJson<DeviceFlowStart>("/api/auth/start", { method: "POST" });
}

export function pollAuthFlow(): Promise<DeviceFlowPoll> {
  return readJson<DeviceFlowPoll>("/api/auth/poll", { method: "POST" });
}

export function logoutAuth(): Promise<{ ok: true }> {
  return readJson<{ ok: true }>("/api/auth/logout", { method: "POST" });
}

export interface AccountSummary {
  sessionId?: string | null;
  id: string;
  providerKind: "github" | "forgejo" | "gitlab";
  providerConfigId: string;
  label: string;
  login: string | null;
  scope: string;
  source: "device" | "oauth" | "gh-cli" | "token" | "env";
  ephemeral: boolean;
  active: boolean;
  capabilities: {
    graphql?: boolean;
    notifications?: boolean;
    projects?: boolean;
    ciWorkflows?: boolean;
    codeSearch?: boolean;
    dependents?: boolean;
    traffic?: boolean;
    stargazerHistory?: boolean;
  };
}

export interface AccountsList {
  sessionId?: string | null;
  ok: true;
  accounts: AccountSummary[];
  activeId: string | null;
}

export function fetchAccounts(): Promise<AccountsList> {
  return readJson<AccountsList>("/api/accounts");
}

export function activateAccount(id: string): Promise<{ ok: true; activeId: string }> {
  return readJson("/api/accounts/activate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
}

export function removeAccount(id: string): Promise<{ ok: true }> {
  const query = new URLSearchParams({ id });
  return readJson(`/api/accounts?${query.toString()}`, { method: "DELETE" });
}

export interface ProviderConfigSummary {
  id: string;
  kind: "github" | "forgejo" | "gitlab";
  label: string;
  webUrl: string;
  tokenSettingsUrl: string;
  supportsDeviceFlow: boolean;
  supportsOAuth: boolean;
  oauthInstanceUrl: string | null;
}

export function fetchProviderConfigs(): Promise<{ ok: true; configs: ProviderConfigSummary[] }> {
  return readJson<{ ok: true; configs: ProviderConfigSummary[] }>("/api/provider-configs");
}

export function addTokenAccount(payload: { providerConfigId?: string; instanceUrl?: string; token: string; label?: string }): Promise<{ ok: true; accountId: string }> {
  return readJson("/api/accounts/add-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchRepos(fresh = false, signal?: AbortSignal): Promise<ReposData> {
  return readJson<ReposData>(`/api/repos${fresh ? "?fresh=1" : ""}`, withSignal(signal), "/api/repos");
}

export function fetchIssues(fresh = false, signal?: AbortSignal): Promise<IssuesData> {
  return readJson<IssuesData>(`/api/issues${fresh ? "?fresh=1" : ""}`, withSignal(signal), "/api/issues");
}

export function fetchPullRequests(fresh = false, signal?: AbortSignal): Promise<PullRequestsData> {
  return readJson<PullRequestsData>(`/api/prs${fresh ? "?fresh=1" : ""}`, withSignal(signal), "/api/prs");
}

export function fetchStargazers(params: {
  repo: string;
  cursor?: string | null;
  direction: "ASC" | "DESC";
}): Promise<{ ok: true; totalCount: number; pageInfo: PageInfo; edges: StargazerNode[] }> {
  const query = new URLSearchParams({ repo: params.repo, direction: params.direction });
  if (params.cursor) query.set("cursor", params.cursor);
  return readJson(`/api/stargazers?${query.toString()}`);
}

export function fetchForks(params: {
  repo: string;
  cursor?: string | null;
  direction: "ASC" | "DESC";
  field: string;
}): Promise<{ ok: true; totalCount: number; pageInfo: PageInfo; nodes: ForkNode[] }> {
  const query = new URLSearchParams({ repo: params.repo, direction: params.direction, field: params.field });
  if (params.cursor) query.set("cursor", params.cursor);
  return readJson(`/api/forks?${query.toString()}`);
}

export type RepoDetailsSection = "overview" | "actions" | "commits" | "milestones" | "releases" | "traffic" | "minimal";

export function fetchRepoDetails(repo: string, section: RepoDetailsSection = "overview", fresh = false): Promise<RepoDetailsData> {
  const query = new URLSearchParams({ repo, section });
  const url = `/api/repo-details?${query.toString()}`;
  return swr<RepoDetailsData>(url, () => readJson(url, undefined, url), { fresh }).promise;
}

export function fetchRepoBranches(repo: string): Promise<{ ok: true; totalCount: number; defaultBranch: string | null; branches: RepoBranch[] }> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/repo-branches?${query.toString()}`);
}

export function fetchRepoDiscussions(repo: string): Promise<{ ok: true; enabled: boolean; totalCount: number; discussions: RepoDiscussion[] }> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/repo-discussions?${query.toString()}`);
}

export function fetchMentionIssues(repo: string): Promise<{ ok: true; items: MentionIssueItem[]; totalCount: number; aliases: string[] }> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/mentions/issues?${query.toString()}`);
}

export function fetchMentionCode(repo: string): Promise<{ ok: true; items: MentionCodeItem[]; totalCount: number; aliases: string[] }> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/mentions/code?${query.toString()}`);
}

export function fetchRepoAliases(repo: string): Promise<{ ok: true; aliases: string[] }> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/repo-aliases?${query.toString()}`);
}

export function addRepoAlias(repo: string, alias: string): Promise<{ ok: true; aliases: string[] }> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/repo-aliases?${query.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ alias }),
  });
}

export function removeRepoAlias(repo: string, alias: string): Promise<{ ok: true; aliases: string[] }> {
  const query = new URLSearchParams({ repo, alias });
  return readJson(`/api/repo-aliases?${query.toString()}`, { method: "DELETE" });
}

export function fetchDependents(repo: string): Promise<{ ok: true; items: DependentItem[]; totalRepos: number; notAvailable: boolean }> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/mentions/dependents?${query.toString()}`);
}

export function fetchReactions(repo: string, days: number, end: number, signal: AbortSignal) {
  const query = new URLSearchParams({ repo, days: String(days), end: String(end) });
  return readJson<{ results: import("../utils/reactions").Result[] }>(`/api/reactions?${query}`, { signal });
}

export function fetchRepoTraffic(repo: string): Promise<RepoTrafficDetails> {
  const query = new URLSearchParams({ repo });
  return readJson(`/api/mentions/referrers?${query.toString()}`);
}

export function fetchRepoInsights(fresh = false, signal?: AbortSignal, repos: string[] = []): Promise<RepoInsightsData> {
  const query = new URLSearchParams();
  if (fresh) query.set("fresh", "1");
  for (const repo of repos) query.append("repo", repo);
  const suffix = query.size ? `?${query.toString()}` : "";
  const cacheKey = repos.length ? `/api/repo-insights?${new URLSearchParams([...repos].sort().map((repo) => ["repo", repo])).toString()}` : "/api/repo-insights";
  return readJson(`/api/repo-insights${suffix}`, withSignal(signal), cacheKey);
}

export function fetchDailyDigests(signal?: AbortSignal, period: "day" | "week" | "month" = "day"): Promise<DailyDigestsData> {
  const query = period === "day" ? "" : `?period=${period}`;
  const cacheKey = `/api/daily-digests${query}`;
  return readJson(`/api/daily-digests${query}`, withSignal(signal), cacheKey);
}

export function fetchCIHealth(fresh = false, signal?: AbortSignal): Promise<CIHealthData> {
  return readJson<CIHealthData>(`/api/ci-health${fresh ? "?fresh=1" : ""}`, withSignal(signal), "/api/ci-health");
}

export function fetchReceivedStars(cacheKey: string, signal?: AbortSignal): Promise<ReceivedStarsData> {
  return readJson<ReceivedStarsData>("/api/received-stars", withSignal(signal), cacheKey);
}

export function fetchNotifications(fresh = false, signal?: AbortSignal): Promise<NotificationsData> {
  return readJson<NotificationsData>(`/api/notifications${fresh ? "?fresh=1" : ""}`, withSignal(signal), "/api/notifications");
}

export function markNotificationRead(threadId: string): Promise<{ ok: true }> {
  return readJson("/api/notifications/read", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ threadId }),
  });
}

export function markAllNotificationsRead(payload: { repo?: string; lastReadAt?: string } = {}): Promise<{ ok: true }> {
  return readJson("/api/notifications/read-all", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchProjects(): Promise<{ ok: true; projects: ProjectSummary[] }> {
  return readJson("/api/projects");
}

export function fetchProject(id: string): Promise<{ ok: true; project: ProjectDetails }> {
  return readJson(`/api/project?id=${encodeURIComponent(id)}`);
}

export function moveProjectItem(payload: {
  projectId: string;
  itemId: string;
  fieldId: string;
  optionId: string | null;
}): Promise<{ ok: true }> {
  return readJson("/api/project/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function agentScope(signal: AbortSignal) {
  return readJson<{ key: string }>("/api/activity?mode=scope", { signal });
}

export function fetchAgents(repo: string, days: number, end: string, signal: AbortSignal) {
  const query = new URLSearchParams({ mode: "agents", repo, days: String(days), end });
  return readJson<{ key: string; data: import("../utils/agents").Snapshot }>(`/api/activity?${query}`, { signal });
}

export function fetchActivity(repo: string, days: number, end: string, signal: AbortSignal) {
  const query = new URLSearchParams({ repo, days: String(days), end });
  return readJson<{ data: import("../utils/activity").Activity }>(`/api/activity?${query}`, { signal });
}

export function fetchActionRuns(repo: string, days: number, end: string, signal: AbortSignal) {
  const query = new URLSearchParams({ repo, days: String(days), end });
  return readJson<{ data: import("../utils/actionRuns").Report }>(`/api/action-runs?${query}`, { signal });
}

export function analyticsSync(body?: { manual: true } | { enabled: boolean; ids: string[] }) {
  type Counts = { requested: number; recorded: number; failed: number; unavailable: number };
  return readJson<{
    resumed: boolean; phase: "running" | "complete" | "partial" | "blocked" | null;
    gaps: import("../utils/recovery").Work["gaps"];
    intervals: import("../utils/recovery").Work["intervals"];
    events: NonNullable<import("../utils/recovery").Work["events"]>;
    enabled: boolean; ids: string[]; running: boolean; source: "manual" | "scheduled" | null;
    attempt: number | null; collected: number | null; next: number | null; retryAt: number | null;
    reason: string | null; result: { repositories: Counts; metrics: Counts } | null;
  }>("/api/analytics-sync", body ? {
    method: "POST", headers: { "Content-Type": "application/json", "X-Gitdeck-Sync": "1" },
    body: JSON.stringify(body),
  } : undefined);
}

export function fetchHistory(query: string, signal: AbortSignal, local?: string) {
  if (local) return readJson<import("../utils/historyReport").Report>("/api/offline/history?" + query,
    { signal, headers: { "X-Gitdeck-Local": local } });
  return readJson<import("../utils/historyReport").Report>("/api/analytics-history?" + query, { signal });
}

export function offlineState(account: string, edit?: { days: number; clear: boolean }) {
  return readJson<import("../utils/offline").OfflineState>("/api/offline", {
    headers: { "X-Gitdeck-Local": account, "Content-Type": "application/json" },
    method: edit ? "POST" : "GET", body: JSON.stringify(edit),
  });
}

export function fetchWeekly(query: URLSearchParams, signal: AbortSignal) {
  return readJson<import("../server/weekly").Weekly>("/api/analytics-history?" + query, { signal });
}
