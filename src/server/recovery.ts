import type { GhRepo } from "../types/github";
import { day, missingTraffic, observe, utc, type Work } from "../utils/recovery";
import { firstDay } from "../utils/history";
import { buckets } from "../utils/trafficHistory";
import { collect } from "./activity";
import { currentSession } from "./analyticsSession";
import { budget, checkScope, providerRead } from "./syncBudget";
import { collectionSummary, readHistory, recordSnapshots } from "./snapshots";
import { readTrafficHistory, recordTraffic } from "./trafficHistory";

export type Summary = ReturnType<typeof collectionSummary>;
export interface Recovery {
  work: Work;
  totals: Summary;
  save: () => void;
}

export async function recover(repos: GhRepo[], time: string, recovery: Recovery) {
  const { work, totals, save } = recovery;
  const today = time.slice(0, 10);
  const state = budget();
  const request = (url: string) => {
    if (state.reason === "auth") throw new Error("Authorization required");
    return providerRead(url, {
      headers: { Authorization: "Bearer " + currentSession()!.account.accessToken },
    });
  };
  const selected = new Map(repos.map(repo => [String(repo.id), repo]));
  for (const task of new Set([...work.pending, ...Array.from(selected.keys(), id => "activity:" + id)])) {
    if (!work.pending.includes(task)) continue;
    checkScope();
    if (state.status().retryAt || state.reason === "auth") break;
    const split = task.indexOf(":");
    const id = task.slice(split + 1);
    const source = task.slice(0, split);
    const repo = selected.get(id);
    if (!repo) {
      if (!state.incomplete && !state.reason) {
        work.pending = work.pending.filter(key => key.slice(key.indexOf(":") + 1) !== id);
        if (source === "snapshot") {
          totals.repositories.failed++;
          totals.metrics.failed += collectionSummary(1, 1).metrics.failed;
        }
        work.failures++;
        save();
      }
      continue;
    }
    if (source !== "snapshot" && work.pending.includes("snapshot:" + id)) continue;
    const gap = work.gaps.filter(g => g.id === id && g.source === "snapshot").at(-1);
    try {
      if (source === "snapshot") {
        const result = await recordSnapshots([repo], time);
        const rows = await readHistory(repo, firstDay(today), today);
        checkScope();
        observe(work, id, rows, today);
        for (const group of ["repositories", "metrics"] as const)
          for (const key of ["recorded", "failed", "unavailable"] as const)
            totals[group][key] += result[group][key];
      } else if (source === "views" || source === "clones") {
        const response = await request("https://api.github.com/repos/" + repo.nameWithOwner + "/traffic/" + source);
        if (!response.ok) {
          if (![403, 404, 405, 410].includes(response.status) || state.status().retryAt) continue;
          work.failures++;
        } else {
          const points = (await response.json())[source];
          const observedAt = new Date().toISOString();
          if (!Array.isArray(points) || buckets(points, observedAt).length !== points.length) continue;
          checkScope();
          await recordTraffic(repo, { [source]: { points, observedAt } });
        }
        if (gap && Date.parse(gap.from) >= Date.parse(firstDay(today))) {
          const history = await readTrafficHistory(repo, gap.from, gap.to);
          missingTraffic(work, id, source, history[source].daily, today);
        }
      } else if (source === "activity" && gap) {
        const until = Date.parse(gap.to) + day;
        const from = Math.max(Date.parse(gap.from), until - 90 * day);
        const data = await collect(repo.nameWithOwner, from, until, url => request(String(url)));
        checkScope();
        if (!data.commits || !data.tickets) {
          if (!work.gaps.some(g => g.id === id && g.source === source && g.to === gap.to))
            work.gaps.push({ id, source, from: gap.from, to: gap.to, expired: false });
          continue;
        }
        work.gaps = work.gaps.filter(g => g.id !== id || g.source !== source || g.to !== gap.to);
        if (from > Date.parse(gap.from))
          work.gaps.push({ id, source, from: gap.from, to: utc(from - day), expired: false });
        // Only retain dated aggregates, never raw issues, commit metadata or credentials.
        (work.events ??= []).push({ id, from: utc(from), to: gap.to, commits: data.commits, tickets: data.tickets });
      }
    } catch {
      checkScope();
      continue;
    }
    checkScope();
    work.pending = work.pending.filter(key => key !== task);
    save();
  }
  return totals;
}
