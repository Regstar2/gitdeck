import type { GhRepo } from "../types/github";

export interface TopicConnection {
  totalCount: number;
  nodes?: ({ topic?: { name?: string } | null } | null)[] | null;
}

export function readTopics(data?: TopicConnection | null): string[] | undefined {
  if (!data?.nodes || data.totalCount !== data.nodes.length) return undefined;
  const names = new Set<string>();
  for (const node of data.nodes) {
    const name = node?.topic?.name?.trim().toLowerCase();
    if (!name) return undefined;
    names.add(name);
  }
  return [...names];
}

function keys(repo: GhRepo) {
  if (!repo.topics) return [":unknown"];
  return repo.topics.length ? [...new Set(repo.topics)] : [":empty"];
}

export function topicView(repos: GhRepo[], selected: Set<string>) {
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const rows = repos.filter(repo => {
    const id = repo.nameWithOwner.toLowerCase();
    if (seen.has(id)) return false;
    seen.add(id);
    const topics = keys(repo);
    for (const key of topics) counts.set(key, (counts.get(key) ?? 0) + 1);
    return !selected.size || topics.some(key => selected.has(key));
  });
  for (const key of selected) if (!counts.has(key)) counts.set(key, 0);
  return { rows, counts: [...counts].sort(([a], [b]) => a.localeCompare(b)) };
}

export function topicGroups(rows: GhRepo[]) {
  const groups = new Map<string, GhRepo[]>();
  for (const row of rows) {
    for (const key of keys(row)) {
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}
