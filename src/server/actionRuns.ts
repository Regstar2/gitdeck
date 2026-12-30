import { sessionRevision, assertCurrent } from "./analyticsSession";
import { normalize, type RawRun, type Report } from "../utils/actionRuns";
import { presetRange, rangeBounds } from "../utils/closedIssues";
import { getActive } from "./accountStore";
import { sendJson } from "./http";
import type { RouteContext } from "./router";
import { requireRepo } from "./routes/shared";

export async function collect(repo: string, from: number, until: number, request: typeof fetch): Promise<Report> {
  const base = "https://api.github.com/repos/" + repo + "/actions/";
  const dates = [from, until - 1000].map(t => new Date(t).toISOString().replace(".000Z", "Z"));
  const rows: RawRun[] = [];
  let partial = false;
  let state: Report["state"];
  try {
    for (let page = 1; page <= 10; page++) {
      const response = await request(base + "runs?created=" + encodeURIComponent(dates.join("..")) +
        "&per_page=100&page=" + page);
      if (!response.ok) {
        const limited = response.status === 429 || (response.status === 403 &&
          (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after") ||
            /rate limit/i.test(await response.text())));
        state = limited ? "rateLimit" : [403, 404].includes(response.status) ? "permission" : "unavailable";
        throw new Error();
      }
      const body = await response.json();
      if (!Array.isArray(body.workflow_runs)) throw new Error();
      rows.push(...body.workflow_runs);
      const next = /rel="next"/.test(response.headers.get("link") ?? "");
      partial = next || body.total_count > rows.length || rows.length >= 1000;
      if (!next && body.workflow_runs.length < 100) break;
    }
  } catch {
    return { runs: null, partial: true, state: state ?? "unavailable" };
  }
  const result = normalize(rows, from, until);
  result.partial ||= partial || new Set(rows.map(r => r.id)).size < rows.length;
  if (result.runs.length || result.partial) return result;
  try {
    const response = await request(base + "workflows?per_page=100");
    if (!response.ok) return { ...result, state: response.status === 429 ||
      response.headers.get("x-ratelimit-remaining") === "0" ? "rateLimit" : "unknown", partial: true };
    const { workflows, total_count } = await response.json();
    if (workflows.some((w: { state: string }) => w.state === "active")) return { ...result, state: "empty" };
    if (total_count === workflows.length) return { ...result, state: total_count ? "disabled" : "none" };
  } catch { /* The run count is still known. */ }
  return { ...result, state: "unknown", partial: true };
}

const cache = new Map<string, { expires: number; data: Report }>();

export async function actionRuns(ctx: RouteContext) {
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
  const data = ctx.url.searchParams.get("fresh") !== "1" && hit && hit.expires > Date.now() ? hit.data :
    await collect(repo, from, until, url => fetch(url, {
      headers: { Authorization: "Bearer " + account.accessToken }, signal: AbortSignal.timeout(15000)
    }));
  const current = await getActive();
  assertCurrent();
  if (current?.id !== account.id || current.accessToken !== account.accessToken)
    return sendJson(ctx.res, 409, { ok: false });
  if (hit?.data !== data && !data.partial) {
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { data, expires: Date.now() + 300000 });
  }
  sendJson(ctx.res, 200, { ok: true, data });
}
