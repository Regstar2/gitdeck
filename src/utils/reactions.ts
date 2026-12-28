export const kinds = ["issues", "pulls", "comments", "reviews", "releases"] as const;
export type Kind = typeof kinds[number];
export const emoji = {
  "+1": "👍", "-1": "👎", laugh: "😄", hooray: "🎉", confused: "😕", heart: "❤️", rocket: "🚀", eyes: "👀",
};
export const keys = Object.keys(emoji) as (keyof typeof emoji)[];
export type Counts = number[];
export type Result = { kind: Kind; counts: Counts | null; partial: boolean; denied: boolean };
export interface Item {
  id: number;
  created_at: string;
  pull_request?: unknown;
  draft?: boolean;
  reactions?: Record<string, number>;
}

export function sum(rows: (Counts | null)[]): Counts | null {
  const valid = rows.filter((row): row is Counts => row !== null);
  return valid.length ? keys.map((_, i) => valid.reduce((n, row) => n + row[i], 0)) : null;
}

export function summarize(kind: Kind, items: Item[], start: number, end: number,
  incomplete = false, denied = false): Result {
  const seen = new Set<number>();
  const rows: Counts[] = [];
  let partial = incomplete;
  for (const item of items) {
    if (kind === "issues" && item.pull_request || kind === "pulls" && !item.pull_request) continue;
    if (kind === "releases" && item.draft) continue;
    const date = Date.parse(item.created_at);
    if (!Number.isFinite(date)) { partial = true; continue; }
    if (date < start || date >= end || seen.has(item.id)) continue;
    const counts = keys.map(key => item.reactions?.[key] ?? NaN);
    if (!Number.isSafeInteger(item.id) || counts.some(n => !Number.isSafeInteger(n) || n < 0)
      || counts.reduce((a, b) => a + b) !== item.reactions?.total_count) {
      partial = true;
      continue;
    }
    seen.add(item.id);
    rows.push(counts);
  }
  return { kind, partial, denied, counts: sum(rows) ?? (partial ? null : keys.map(() => 0)) };
}
