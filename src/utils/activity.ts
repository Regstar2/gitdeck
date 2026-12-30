import { utcDay } from "./closedIssues";

export interface Entry {
  sha?: string;
  commit?: { committer?: { date: string } };
  id?: number;
  state?: string;
  created_at?: string;
  closed_at?: string | null;
  pull_request?: { merged_at?: string | null };
}

export type Series = Record<string, number[]>;
export interface Activity {
  branch: string | null;
  commits: Series | null;
  tickets: Series | null;
  limited: boolean;
}

export function series(rows: Entry[], commits: boolean, from: number, until: number): Series | null {
  const result: Series = {};
  const seen = new Set<string | number>();
  function add(date: string | null | undefined, index: number) {
    const time = Date.parse(date ?? "");
    if (!Number.isFinite(time)) throw new Error("Missing activity date");
    if (time >= from && time < until) {
      const day = utcDay(new Date(time));
      (result[day] ??= [0, 0, 0, 0, 0, 0])[index]++;
    }
  }
  for (const row of rows) {
    const key = commits ? row.sha : row.id;
    if (!key) return null;
    if (seen.has(key)) {
      if (!commits) return null;
      continue;
    }
    seen.add(key);
    if (commits) add(row.commit?.committer?.date, 0);
    else {
      const pr = row.pull_request;
      add(row.created_at, pr ? 3 : 1);
      if (row.state === "closed") {
        if (pr && pr.merged_at === undefined) return null;
        if (pr?.merged_at) add(pr.merged_at, 4);
        else add(row.closed_at, pr ? 5 : 2);
      } else if (row.state !== "open") return null;
    }
  }
  return result;
}

export function counts(groups: Activity[], day?: string) {
  return Array.from({ length: 6 }, (_, index) => {
    const sources = groups.map(g => index ? g.tickets : g.commits).filter((s): s is Series => !!s);
    if (!sources.length) return null;
    return sources.reduce((n, s) => n + (day ? s[day]?.[index] ?? 0 :
      Object.values(s).reduce((a, row) => a + row[index], 0)), 0);
  });
}
