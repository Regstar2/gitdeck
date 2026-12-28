const DAY = 86_400_000;

export interface ClosedIssueRange {
  start: string;
  end: string;
}

export type ClosedIssueStatus = "complete" | "permission" | "rateLimit" | "unavailable";
export interface ClosedIssueGroup {
  repo: string;
  status: ClosedIssueStatus;
  days: Record<string, number>;
}

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function dayTime(day: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
  const time = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(time) && utcDay(new Date(time)) === day ? time : NaN;
}

export function rangeBounds({ start, end }: ClosedIssueRange): { from: number; until: number } | null {
  const from = dayTime(start);
  const last = dayTime(end);
  return Number.isFinite(from) && Number.isFinite(last) && from <= last
    ? { from, until: last + DAY } : null;
}

export function presetRange(days: number, now = new Date()): ClosedIssueRange {
  const end = utcDay(now);
  return { start: utcDay(new Date(dayTime(end) - (days - 1) * DAY)), end };
}

export function summarizeClosedIssues(names: string[], groups: ClosedIssueGroup[], range: ClosedIssueRange) {
  const byRepo = new Map(groups.map(group => [group.repo.toLowerCase(), group]));
  const rows = [...new Set(names.map(name => name.toLowerCase()))].map(repo => {
    const group = byRepo.get(repo);
    const status = group?.status ?? "unavailable";
    return { repo, status, count: status === "complete"
      ? Object.values(group!.days).reduce((a, b) => a + b, 0) : null };
  });
  const complete = rows.filter(row => row.status === "complete").length;
  const total = complete || !rows.length ? rows.reduce((sum, row) => sum + (row.count ?? 0), 0) : null;
  const bounds = rangeBounds(range);
  const trend: { start: string; end: string; count: number }[] = [];
  if (complete === rows.length && bounds) {
    // Limit the number of bars while retaining a continuous partition of the selected days.
    const bucket = Math.max(1, Math.ceil((bounds.until - bounds.from) / DAY / 14)) * DAY;
    for (let time = bounds.from; time < bounds.until; time += bucket) {
      trend.push({ start: utcDay(new Date(time)), end: utcDay(new Date(Math.min(time + bucket, bounds.until) - DAY)), count: 0 });
    }
    for (const row of rows) {
      for (const [day, count] of Object.entries(byRepo.get(row.repo)!.days)) {
        const index = Math.floor((dayTime(day) - bounds.from) / bucket);
        if (trend[index]) trend[index].count += count;
      }
    }
  }
  return { rows, complete, total, partial: complete < rows.length, trend };
}
