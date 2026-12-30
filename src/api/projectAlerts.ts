import { fetchForSession } from "./github";
import type { IssuesData, PullRequestsData, RepoDetailsData } from "../types/github";
import type { Report } from "../utils/actionRuns";
import { presetRange } from "../utils/closedIssues";
import { milestone, observe, type State, type Sample } from "../utils/projectAlerts";

export async function checkProjects(initial: State, visible: string[], signal: AbortSignal) {
  let state = initial;
  let partial = false;
  const time = Date.now();
  async function get<T>(url: string): Promise<T> {
    signal.throwIfAborted();
    const response = await fetchForSession(url, { signal });
    const offline = response.headers.get("X-Gitdeck-Offline");
    if (!response.ok || (offline && offline !== "online")) throw new Error();
    const data = await response.json();
    if (!data.ok || data.incomplete || data.partial || data.stale) throw new Error();
    return data;
  }

  for (const rule of state.enabled) {
    const repos = state.repos.filter(repo => visible.includes(repo));
    if (!repos.length) break;
    if (rule === "issues" || rule === "prs") {
      try {
        const data = rule === "issues" ? await get<IssuesData>("/api/issues?fresh=1")
          : await get<PullRequestsData>("/api/prs?fresh=1");
        const rows = "issues" in data ? data.issues : data.pullRequests;
        if (!(Date.parse(data.fetchedAt) >= time - 1000)) throw new Error();
        for (const repo of repos) {
          const samples = rows.filter(r => r.repository.nameWithOwner === repo).map(r => ({
            path: (rule === "issues" ? "issues/" : "pull/") + r.number, version: r.updatedAt, active: true,
          }));
          state = observe(state, repo, rule, samples, time);
        }
      } catch { partial = true; }
      continue;
    }
    for (const repo of repos) {
      signal.throwIfAborted();
      try {
        const query = new URLSearchParams({ repo, fresh: "1" });
        let rows: Sample[] | null;
        if (rule === "actions") {
          query.set("days", "7");
          query.set("end", presetRange(7).end);
          const { data } = await get<{ data: Report }>("/api/action-runs?" + query);
          rows = data.partial || !data.runs ? null : data.runs.map(r => ({
            path: "actions/runs/" + r.id, version: r.result + ":" + (r.attempt ?? 1), active: r.result === "failure",
          }));
        } else {
          query.set("section", rule);
          const data = await get<RepoDetailsData & { paths?: string[] }>("/api/repo-details?" + query);
          if (rule === "security") {
            rows = data.paths?.map(path => ({ path, version: "open", active: true })) ?? null;
          } else if (!data.meta || data.errors?.[rule] !== null) rows = null;
          else if (rule === "milestones") {
            rows = data.milestones?.map(m => milestone(m.number, m.due_on, state.days, time)) ?? null;
          } else {
            rows = data.releases?.filter(r => !r.draft && r.published_at).map(r => ({
              path: "releases/tag/" + encodeURIComponent(r.tag_name), version: String(r.id), active: true,
            })) ?? null;
          }
        }
        if (!rows) partial = true;
        state = observe(state, repo, rule, rows, time);
      } catch { partial = true; }
    }
  }
  return { state, partial };
}
