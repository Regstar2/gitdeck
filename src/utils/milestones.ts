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
  const day = utcDate(date);
  return day < today ? "overdue" : day === today ? "today" : "future";
}

export function selectMilestones(groups: Group[], scope: Set<string>, query: string, due: string, sort: string, today: string) {
  const search = query.trim().toLowerCase();
  return groups.filter(g => scope.has(g.repo)).flatMap(({ repo, items }) =>
    items.map(item => ({ ...item, repo, day: item.due_on ? utcDate(item.due_on) : null, status: deadline(item.due_on, today), ratio: progress(item) }))
  ).filter(item => (!due || item.status === due) &&
    [item.title, item.description, item.repo].some(value => value?.toLowerCase().includes(search))
  ).sort((a, b) => {
    if (sort !== "date") {
      if (a.ratio === null && b.ratio !== null) return 1;
      if (b.ratio === null && a.ratio !== null) return -1;
      if (a.ratio !== b.ratio) return (a.ratio! - b.ratio!) * (sort === "asc" ? 1 : -1);
    }
    return (a.day ?? "9999-12-31").localeCompare(b.day ?? "9999-12-31", "en", { ignorePunctuation: false }) ||
      a.repo.localeCompare(b.repo) || a.number - b.number;
  });
}

function utcDate(value: string) {
  return new Date(value).toISOString().slice(0, 10);
}

export type MilestoneRows = ReturnType<typeof selectMilestones>;

export function shiftMonth(month: string, delta: number) {
  const first = new Date(month + "-01");
  first.setUTCMonth(first.getUTCMonth() + delta);
  return first.toISOString().slice(0, 7);
}

export function calendarMonth(month: string, rows: MilestoneRows) {
  const first = new Date(month + "-01");
  const offset = (first.getUTCDay() + 6) % 7;
  const byDay = new Map<string, MilestoneRows>();
  for (const row of rows) {
    if (!row.day?.startsWith(month + "-")) continue;
    const events = byDay.get(row.day) ?? [];
    events.push(row);
    byDay.set(row.day, events);
  }
  const days = [];
  while (first.toISOString().startsWith(month + "-")) {
    const day = utcDate(first.toISOString());
    days.push({ day, events: byDay.get(day) ?? [] });
    first.setUTCDate(first.getUTCDate() + 1);
  }
  return { days, offset, empty: !byDay.size };
}
