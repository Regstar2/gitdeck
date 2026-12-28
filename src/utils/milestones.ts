import type { RepoMilestone } from "../types/github";

export interface Group {
  repo: string;
  unavailable: boolean;
  items: RepoMilestone[];
}

export function progress(item: RepoMilestone) {
  const total = item.open_issues + item.closed_issues;
  return total ? item.closed_issues / total : null;
}

// Compare UTC calendar days. A deadline stays current through its entire UTC day.
export function deadline(date: string | null, today: string): "undated" | "overdue" | "today" | "future" {
  if (!date) return "undated";
  const day = date.slice(0, 10);
  return day < today ? "overdue" : day === today ? "today" : "future";
}

export function selectMilestones(groups: Group[], scope: Set<string>, query: string, due: string, sort: string, today: string) {
  const search = query.trim().toLowerCase();
  return groups.filter(g => scope.has(g.repo)).flatMap(({ repo, items }) =>
    items.map(item => ({ ...item, repo, status: deadline(item.due_on, today), ratio: progress(item) }))
  ).filter(item => (!due || item.status === due) &&
    [item.title, item.description, item.repo].some(value => value?.toLowerCase().includes(search))
  ).sort((a, b) => {
    if (sort !== "date") {
      if (a.ratio === null && b.ratio !== null) return 1;
      if (b.ratio === null && a.ratio !== null) return -1;
      if (a.ratio !== b.ratio) return (a.ratio! - b.ratio!) * (sort === "asc" ? 1 : -1);
    }
    return (a.due_on ?? "9999-12-31").localeCompare(b.due_on ?? "9999-12-31", "en", { ignorePunctuation: false }) ||
      a.repo.localeCompare(b.repo) || a.number - b.number;
  });
}
