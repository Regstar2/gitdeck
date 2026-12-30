import { observe } from "./agents";
import { agentKey } from "../utils/agents";
import { currentSession, sessionRevision, assertCurrent } from "./analyticsSession";
import { series, type Activity, type Entry } from "../utils/activity";
import { presetRange, rangeBounds } from "../utils/closedIssues";
import { getActive } from "./accountStore";
import { sendJson } from "./http";
import type { RouteContext } from "./router";
import { requireRepo } from "./routes/shared";

export async function collect(repo: string, from: number, until: number, request: typeof fetch) {
  const result: Activity = { branch: null, commits: null, tickets: null, limited: false };
  async function get(path: string) {
    const response = await request("https://api.github.com/repos/" + repo + path);
    if (response.status === 429 || (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after") ||
      /rate limit/i.test(await response.clone().text())))) result.limited = true;
    return response;
  }
  const since = new Date(from - 1000).toISOString();
  async function load(commits: boolean) {
    try {
      let path = "/issues?state=all&sort=updated&direction=asc";
      if (commits) {
        const response = await get("");
        if (!response.ok) return null;
        const branch = (await response.json()).default_branch;
        if (!branch || typeof branch !== "string") return null;
        result.branch = branch;
        path = "/commits?sha=" + encodeURIComponent(branch) + "&until=" + new Date(until).toISOString();
      }
      const rows: Entry[] = [];
      for (let page = 1; page <= 10; page++) {
        const response = await get(path + "&since=" + since + "&per_page=100&page=" + page);
        if (commits && page === 1 && response.status === 409 &&
          /repository is empty/i.test(await response.text())) return {};
        if (!response.ok) return null;
        const items = await response.json();
        if (!Array.isArray(items)) return null;
        rows.push(...items);
        if (!/rel="next"/.test(response.headers.get("link") ?? "") && items.length < 100)
          return series(rows, commits, from, until);
      }
    } catch { return null; }
    return null;
  }
  result.commits = await load(true);
  if (!result.limited) result.tickets = await load(false);
  return result;
}

const cache = new Map<string, { expires: number; data: Activity }>();

export async function activity(ctx: RouteContext) {
  const session = currentSession();
  const mode = ctx.url.searchParams.get("mode");
  if (mode === "scope" && session) return sendJson(ctx.res, 200, {
    ok: true, key: agentKey(session.scope, session.account.id)
  });
  const repo = requireRepo(ctx);
  if (!repo) return;
  const days = Number(ctx.url.searchParams.get("days"));
  if (![7, 30, 90].includes(days)) return sendJson(ctx.res, 400, { ok: false });
  const range = presetRange(days);
  if (range.end !== ctx.url.searchParams.get("end")) return sendJson(ctx.res, 400, { ok: false });
  const account = await getActive();
  if (account?.providerKind !== "github") return sendJson(ctx.res, 403, { ok: false });
  const key = JSON.stringify([account.id, sessionRevision(), repo, range]);
  const hit = cache.get(key);
  const { from, until } = rangeBounds(range)!;
  if (mode === "agents" && session) {
    const data = await observe(repo, from, url => fetch(url, {
      headers: { Authorization: "Bearer " + session.account.accessToken }, signal: AbortSignal.timeout(8000)
    }));
    return sendJson(ctx.res, 200, { ok: true, data, key: agentKey(session.scope, session.account.id) });
  }
  const data = hit && hit.expires > Date.now() ? hit.data :
    await collect(repo, from, until, url => fetch(url, {
      headers: { Authorization: "Bearer " + account.accessToken }, signal: AbortSignal.timeout(15000)
    }));
  const current = await getActive();
  assertCurrent();
  if (current?.id !== account.id || current.accessToken !== account.accessToken)
    return sendJson(ctx.res, 409, { ok: false });
  if (hit?.data !== data && data.commits && data.tickets) {
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { data, expires: Date.now() + 300000 });
  }
  sendJson(ctx.res, 200, { ok: true, data });
}
