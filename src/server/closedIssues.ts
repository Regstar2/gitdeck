import { createHash } from "node:crypto";
import { rangeBounds, utcDay, type ClosedIssueGroup, type ClosedIssueRange, type ClosedIssueStatus } from "../utils/closedIssues";
import { getActive } from "./accountStore";
import { parseJsonBody, sendJson } from "./http";
import type { RouteContext } from "./router";

type Bounds = NonNullable<ReturnType<typeof rangeBounds>>;
const TTL = 5 * 60 * 1000;
const cache = new Map<string, { expires: number; group: ClosedIssueGroup }>();
let generation = 0;
export function invalidateClosedIssues() { cache.clear(); generation++; }

async function failureStatus(response: Response): Promise<ClosedIssueStatus> {
  if (response.status === 429 || (response.status === 403 &&
    (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after") ||
      /rate limit/i.test(await response.text())))) return "rateLimit";
  return [401, 403, 404].includes(response.status) ? "permission" : "unavailable";
}

interface IssueRow {
  id: number;
  state: string;
  closed_at: string | null;
  pull_request?: unknown;
}

export async function collectClosedIssues(names: string[], credential: string, bounds: Bounds, signal: AbortSignal) {
  const groups = names.map(repo => ({ repo, status: "unavailable", days: {} } as ClosedIssueGroup));
  let index = 0;
  let limited = false;
  async function worker() {
    while (index < groups.length) {
      signal.throwIfAborted();
      const group = groups[index++];
      if (limited) { group.status = "rateLimit"; continue; }
      const seen = new Set<number>();
      const days: Record<string, number> = {};
      try {
        for (let page = 1; ; page++) {
          signal.throwIfAborted();
          if (limited) { group.status = "rateLimit"; break; }
          // Since filters updated_at, not closed_at. Widen by one second for inclusive start.
          const query = new URLSearchParams({
            state: "closed", sort: "created", direction: "asc", per_page: "100",
            since: new Date(bounds.from - 1000).toISOString().replace(".000Z", "Z"), page: String(page),
          });
          const response = await fetch(`https://api.github.com/repos/${group.repo.split("/").map(encodeURIComponent).join("/")}/issues?${query}`, {
            headers: { Authorization: `Bearer ${credential}`, Accept: "application/vnd.github+json",
              "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "gitdeck" },
            signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
          });
          if (!response.ok) {
            group.status = await failureStatus(response);
            if (group.status === "rateLimit") limited = true;
            break;
          }
          const rows: IssueRow[] = await response.json();
          if (!Array.isArray(rows)) throw new Error("Invalid issue page");
          const before = seen.size;
          for (const row of rows) {
            if (!row || !Number.isSafeInteger(row.id)) throw new Error("Invalid issue ID");
            if (seen.has(row.id)) continue;
            seen.add(row.id);
            if ("pull_request" in row || row.state === "open") continue;
            if (row.state !== "closed" || !row.closed_at) throw new Error("Invalid closed issue");
            const closed = Date.parse(row.closed_at);
            if (!Number.isFinite(closed)) throw new Error("Invalid closure timestamp");
            if (closed >= bounds.from && closed < bounds.until) {
              const day = utcDay(new Date(closed));
              days[day] = (days[day] ?? 0) + 1;
            }
          }
          const hasNext = /;\s*rel="next"/.test(response.headers.get("link") ?? "");
          if (rows.length && seen.size === before) throw new Error("Repeated issue page");
          if (!hasNext && rows.length < 100) {
            group.status = "complete";
            group.days = days;
            break;
          }
          if (!rows.length) throw new Error("Empty non-terminal issue page");
        }
      } catch {
        signal.throwIfAborted();
        group.status = "unavailable";
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, groups.length) }, worker));
  return groups;
}

interface Query extends ClosedIssueRange {
  account: string;
  repos: string[];
  fresh?: boolean;
}

export async function closedIssues(ctx: RouteContext) {
  const { res, req } = ctx;
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  const body = await parseJsonBody<Query>(req, res);
  if (!body) return;
  const range = typeof body.start === "string" && typeof body.end === "string" ? rangeBounds(body) : null;
  if (!range || !Array.isArray(body.repos) || body.repos.some(name =>
    typeof name !== "string" || !/^[a-z0-9_-]+\/[a-z0-9_.-]+$/i.test(name) || /\/\.{1,2}$/.test(name))) {
    return sendJson(res, 400, { ok: false });
  }
  try {
    const account = await getActive();
    if (!account || account.id !== body.account) return sendJson(res, 401, { ok: false });
    if (account.providerKind !== "github") return sendJson(res, 400, { ok: false, unsupported: true });
    const version = generation;
    const names = [...new Set(body.repos.map(name => name.toLowerCase()))];
    const credentialKey = createHash("sha256").update(account.accessToken).digest("hex");
    const prefix = JSON.stringify([account.id, credentialKey, body.start, body.end]);
    const key = (name: string) => prefix + name;
    const groups = new Map<string, ClosedIssueGroup>();
    for (const name of names) {
      const entry = cache.get(key(name));
      if (!body.fresh && entry && entry.expires > Date.now()) groups.set(name, entry.group);
    }
    const missing = names.filter(name => !groups.has(name));
    const fetched = await collectClosedIssues(missing, account.accessToken, range, controller.signal);
    const current = await getActive();
    controller.signal.throwIfAborted();
    if (generation !== version || current?.id !== account.id || current.accessToken !== account.accessToken) {
      return sendJson(res, 409, { ok: false });
    }
    for (const group of fetched) {
      groups.set(group.repo, group);
      cache.delete(key(group.repo));
      if (group.status === "complete") cache.set(key(group.repo), { group, expires: Date.now() + TTL });
    }
    // Keep storage bounded even for many different custom periods.
    for (const [k, entry] of cache) if (entry.expires <= Date.now()) cache.delete(k);
    while (cache.size > 2000) cache.delete(cache.keys().next().value!);
    sendJson(res, 200, { ok: true, groups: names.map(name => groups.get(name)) });
  } catch {
    if (!controller.signal.aborted) sendJson(res, 502, { ok: false });
  }
}
