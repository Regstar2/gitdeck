import { activityCells, cell, historyCell, week } from "../utils/weekly";
import { report, type Series } from "../utils/historyReport";
import { utc, type Work } from "../utils/recovery";
import { currentSession, assertCurrent } from "./analyticsSession";
import { collect } from "./activity";
import { restApi } from "./githubClient";
import { readMetric } from "./historyReport";
import { sendJson } from "./http";
import { collectReactions } from "./reactions";
import type { RouteContext } from "./router";
import { requireRepo } from "./routes/shared";
import { openSecurityPaths } from "./securityAlerts";
import { loadSnapshots } from "./snapshots";
import { providerRead } from "./syncBudget";

type Milestone = { number: number; title: string; due_on: string | null; open_issues: number; closed_issues: number };
type Run = { id: number; created_at: string; conclusion: string | null };
type Release = { published_at: string | null; draft: boolean; id: number; tag_name: string };

async function build(repo: string, id: string, now: number, current: boolean, events: Work["events"]) {
  const period = week(now, current);
  const { from, to, prior, before, until } = period;
  const today = utc(now);
  const session = currentSession()!;
  const rows = (await loadSnapshots(today))["id:" + id] ?? [];
  const coverage: Record<number, Pick<ReturnType<typeof report>["total"], "covered" | "days" | "start" | "end">> = {};
  function record(index: number, { covered, days, start, end }: ReturnType<typeof report>["total"]) {
    coverage[index] = { covered, days, start, end };
  }
  function change(name: "stars" | "forks" | "watchers") {
    const samples: Series = new Map();
    for (const row of rows) {
      const m = row.metrics?.[name];
      if (m && m.value !== null && m.observedAt)
        samples.set(row.date, { value: m.value, at: m.observedAt, partial: m.status !== "recorded" });
    }
    const r = report("stars", [samples], from, to, current ? null : prior);
    record({ stars: 8, forks: 9, watchers: 10 }[name], r.total);
    return historyCell(r.total, r.previous ?? undefined, true);
  }
  async function metric(name: "views" | "clones" | "downloads" | "commits") {
    const get = async (a: string, b: string) =>
      (await readMetric(name, [id], events, a, b, null, today).catch(() => null))?.total;
    const value = await get(from, to);
    if (value) record({ downloads: 11, views: 12, clones: 13, commits: 0 }[name], value);
    return value ? historyCell(value, current ? undefined : await get(prior, before), false) : cell(null);
  }
  const activity = await collect(repo, Date.parse(current ? from : prior), until, url =>
    providerRead(String(url), { redirect: "error", headers: { Authorization: "Bearer " + session.account.accessToken } }));
  const delivery = activityCells(activity, period);
  if (!activity.commits) delivery[0] = await metric("commits");
  async function get<T>(path: string) {
    const r = await restApi<T>("/repos/" + repo + "/" + path).catch(() => null);
    return r?.ok ? r.data : null;
  }
  const milestones = await get<Milestone[]>("milestones?state=open&per_page=100");
  const releases = await get<Release[]>("releases?per_page=100");
  const runs = await get<{ total_count: number; workflow_runs: Run[] }>(
    "actions/runs?per_page=100&created=" + (current ? from : prior) + ".." + to);
  const start = Date.parse(from);
  function dated(dates: number[] | undefined, partial: boolean) {
    if (!dates || dates.some(d => !Number.isFinite(d))) return cell(null);
    return cell(dates.filter(d => d >= start && d < until).length,
      current ? null : dates.filter(d => d >= Date.parse(prior) && d < start).length, partial);
  }
  const published = releases?.filter(r => !r.draft && r.published_at);
  const ci = (outcome: string) => dated(runs?.workflow_runs.filter(r => r.conclusion === outcome)
    .map(r => Date.parse(r.created_at)), !!runs && runs.total_count > runs.workflow_runs.length);
  const reactions = await collectReactions(repo, start, until);
  const numbers = reactions.flatMap(r => r.counts ?? []);
  const alerts = await openSecurityPaths(repo).catch(() => null);
  const values = [...delivery, dated(published?.map(r => Date.parse(r.published_at!)), releases?.length === 100),
    ci("success"), ci("failure"), change("stars"), change("forks"), change("watchers"),
    await metric("downloads"), await metric("views"), await metric("clones"),
    cell(numbers.length ? numbers.reduce((a,b) => a+b, 0) : null, null, reactions.some(r => r.partial)),
    cell(milestones?.length ?? null, null, milestones?.length === 100), cell(alerts?.length ?? null)];
  return { observedAt: new Date(now).toISOString(), coverage, values, alerts, milestones: milestones?.map(m => ({ number: m.number, title: m.title,
    due: m.due_on, closed: m.closed_issues, total: m.open_issues + m.closed_issues,
    overdue: !!m.due_on && m.due_on.slice(0, 10) < today })) ?? [],
    failures: runs?.workflow_runs.filter(r => r.conclusion === "failure" && Date.parse(r.created_at) >= start &&
      Date.parse(r.created_at) < until).map(r => r.id) ?? [],
    releases: published?.filter(r => Date.parse(r.published_at!) >= start && Date.parse(r.published_at!) < until)
      .map(r => r.tag_name) ?? [] };
}

export type Weekly = Awaited<ReturnType<typeof build>>;

export async function weekly(ctx: RouteContext, events: Work["events"]) {
  const repo = requireRepo(ctx);
  if (!repo) return;
  const now = Date.now();
  const params = ctx.url.searchParams;
  const id = params.get("id");
  const session = currentSession();
  if (!session || !id || params.get("today") !== utc(now) || params.get("session") !== session.publicId)
    return sendJson(ctx.res, 409, { ok: false });
  const result = await restApi<{ node_id: string; id: number; full_name: string }>("/repos/" + repo);
  if (!result.ok || result.data.full_name !== repo ||
      (result.data.node_id !== id && String(result.data.id) !== id))
    return sendJson(ctx.res, 403, { ok: false });
  const data = await build(repo, id, now, params.get("current") === "true", events);
  assertCurrent();
  sendJson(ctx.res, 200, { ok: true, ...data });
}
