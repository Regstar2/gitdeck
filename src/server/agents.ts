import type { Actor, Observation, Snapshot } from "../utils/agents";

type RecordRow = {
  number: number; user: Actor; state: string; created_at: string; updated_at: string;
  labels?: { name: string }[]; assignees?: { login: string }[]; pull_request?: unknown;
  merged_at?: string; draft?: boolean; requested_reviewers?: unknown[]; requested_teams?: unknown[];
  head?: { sha: string }; actor?: Actor; event?: string; issue?: { number: number; pull_request?: unknown };
  sha: string; author: Actor; commit?: { author?: { date?: string } };
};

export async function observe(repo: string, from: number, request: typeof fetch): Promise<Snapshot> {
  const rows: Observation[] = [];
  let partial = false, limited = false;
  const start = Date.now();
  async function get(path: string) {
    if (limited || Date.now() - start > 24000) return null;
    try {
      const response = await request("https://api.github.com/repos/" + repo + path);
      if (response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0" ||
          response.headers.has("retry-after")) limited = true;
      if (response.ok) return await response.json();
    } catch { /* Independent sources remain usable. */ }
    return null;
  }
  async function pages(path: string): Promise<RecordRow[]> {
    const items: RecordRow[] = [];
    for (let page = 1; page <= 2; page++) {
      const batch = await get(path + "&per_page=50&page=" + page);
      if (!Array.isArray(batch)) break;
      items.push(...batch);
      if (batch.length < 50) return items;
    }
    partial = true;
    return items;
  }
  const tickets = await pages("/issues?state=all&sort=updated&direction=desc");
  const pulls = await pages("/pulls?state=all&sort=updated&direction=desc");
  const heads = new Map<string,string>();
  for (const item of [...tickets.filter(t => !t.pull_request), ...pulls]) {
    const pr = !!item.head;
    const ref = (pr ? "pull/" : "issues/") + item.number;
    const review = item.requested_reviewers?.length || item.requested_teams?.length;
    const state = item.merged_at ? "merged" : item.state !== "open" ? item.state :
      item.draft ? "draft" : review ? "review" : "open";
    rows.push({ kind: pr ? "pr" : "issue", ref, state, actor: item.user && pick(item.user),
      at: item.created_at, updated: item.updated_at, labels: item.labels?.map(l => l.name),
      owners: item.assignees?.map(a => a.login) });
    if (item.head && Date.parse(item.updated_at) >= from) heads.set(ref, item.head.sha);
  }
  for (const e of await pages("/issues/events?sort=created")) {
    if (!e.issue || !e.event || !["closed","assigned","merged"].includes(e.event)) continue;
    const pr = !!e.issue.pull_request;
    if (pr && e.event !== "merged") continue;
    rows.push({ kind: e.event as Observation["kind"], ref: (pr ? "pull/" : "issues/") + e.issue.number,
      at: e.created_at, actor: pick(e.actor) });
  }
  for (const c of await pages("/commits?since=" + new Date(from).toISOString())) {
    const at = c.commit?.author?.date;
    if (at) rows.push({ kind: "commit", ref: "commit/" + c.sha, actor: pick(c.author), at });
  }
  if (heads.size > 5) partial = true;
  for (const [ref, sha] of [...heads].slice(0,5)) {
    const data = await get("/commits/" + sha + "/check-runs?per_page=100");
    if (!Array.isArray(data?.check_runs)) { partial = true; continue; }
    if (data.total_count > data.check_runs.length) partial = true;
    const runs: { status: string; conclusion: string; started_at: string; completed_at: string }[] = data.check_runs;
    const time = (r: typeof runs[number]) => Date.parse(r.completed_at || r.started_at);
    const last = runs.filter(r => Number.isFinite(time(r))).sort((a,b) => time(b)-time(a))[0];
    if (last) rows.find(r => r.ref === ref)!.check =
      (last.conclusion || last.status) + " · " + (last.completed_at || last.started_at);
  }
  return { rows, partial, limited, fetched: new Date().toISOString() };
}

function pick(user?: Actor) {
  return user ? { login: user.login, id: user.id } : null;
}