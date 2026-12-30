import type { GhRepo } from "../types/github";

export function summarize(repos: GhRepo[]) {
  const seen = new Set<string>();
  const rows = repos.filter(repo => {
    const key = repo.nameWithOwner.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  function total(field: "openIssueCount" | "openPrCount") {
    let count = 0;
    let known = 0;
    for (const repo of rows) {
      const value = repo[field];
      if (value == null) continue;
      count += value;
      known++;
    }
    return { count: known || !rows.length ? count : null, partial: known < rows.length };
  }
  const lastPush = rows.reduce((latest, repo) =>
    Date.parse(repo.pushedAt) > latest ? Date.parse(repo.pushedAt) : latest, -Infinity);
  return { rows, issues: total("openIssueCount"), prs: total("openPrCount"),
    lastPush: Number.isFinite(lastPush) ? lastPush : null };
}
