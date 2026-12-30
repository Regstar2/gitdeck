import { useEffect, useState } from "react";
import { fetchActionRuns, fetchActivity, fetchReactions } from "../../api/github";
import { presetRange } from "../../utils/closedIssues";
import type { Observation } from "../../utils/ranking";
import { kinds, sum } from "../../utils/reactions";

export const labels = {
  stars: "metric.stars", forks: "metric.forks", subscribers: "analytics.subscribers",
  downloads: "repoDetails.releaseDownloads", views: "repoDetails.views14",
  clones: "repoDetails.clones14", releases: "repoDetails.releases",
  commits: "activity.commits", runs: "ci.runs", reactions: "reaction.title",
} as const;
export type Metric = keyof typeof labels;

async function request(metric: Metric, name: string, now: number, signal: AbortSignal) {
  const end = presetRange(30, new Date(now)).end;
  if (metric === "runs") {
    const { data } = await fetchActionRuns(name, 30, end, signal);
    return { value: data.runs?.length ?? null, partial: data.partial, stop: data.state === "rateLimit" };
  }
  if (metric === "commits") {
    const { data } = await fetchActivity(name, 30, end, signal);
    return { value: data.commits ? Object.values(data.commits).reduce((n, day) => n + day[0], 0) : null,
      stop: data.limited };
  }
  const { results } = await fetchReactions(name, 30, now, signal);
  return { value: sum(results.map(r => r.counts))?.reduce((a, b) => a + b, 0) ?? null,
    partial: results.length !== kinds.length || results.some(r => r.partial || !r.counts), stop: false };
}

export function useRanking(metric: Metric, scope: string) {
  const [now] = useState(Date.now);
  const [remote, setRemote] = useState<Record<string, Observation>>({});
  const [limited, setLimited] = useState(false);
  const lazy = ["runs", "commits", "reactions"].includes(metric);
  const names: string[] = JSON.parse(scope);
  const limit = metric === "reactions" ? Math.min(10, names.length) : names.length;
  useEffect(() => {
    if (!lazy) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      for (const name of JSON.parse(scope).slice(0, limit)) {
        const result = await request(metric, name, now, signal).catch(() => ({ value: null, stop: false }));
        if (signal.aborted) return;
        setRemote(old => ({ ...old, [name]: result }));
        if (result.stop) {
          setLimited(true);
          break;
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [scope, lazy, limit, metric, now]);
  return { now, remote, lazy, limited, loading: lazy && Object.keys(remote).length < limit };
}
