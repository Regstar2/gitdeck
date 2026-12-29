import type { downloads } from "./downloads";

export interface Inventory {
  observedAt: string;
  complete: boolean;
  cumulative: number | null;
  assets: {
    releaseId: number;
    tag: string;
    published: number;
    id: number;
    name: string;
    count: number | null;
  }[];
}

export function inventory(stats: ReturnType<typeof downloads> | null, observedAt: string): Inventory {
  return {
    observedAt,
    complete: stats?.total != null && stats.historyComplete,
    cumulative: stats?.total ?? null,
    assets: stats?.releases.flatMap(({ id, tag, published, assets }) =>
      assets.map(asset => ({ releaseId: id, tag, published, ...asset }))) ?? [],
  };
}

type Asset = Inventory["assets"][number];
const identity = (a: Asset) => a.releaseId + ":" + a.id;

function compare(previous: Inventory | undefined, current: Inventory) {
  const before = new Map(previous?.assets.map(a => [identity(a), a]));
  const after = new Map(current.assets.map(a => [identity(a), a]));
  const changes = Array.from(new Set([...before.keys(), ...after.keys()]), key => {
    const old = before.get(key);
    const asset = after.get(key);
    const status = !current.complete ? "incomplete"
      : !previous ? "baseline"
      : !asset ? "removed"
      : !old ? (asset.published > Date.parse(previous.observedAt) ? "newRelease" : "firstSeen")
      : asset.count == null || old.count == null ? "unknown"
      : asset.count < old.count ? "reset" : "measured";
    const increase = status === "measured" ? asset!.count! - old!.count! : null;
    return { key, status, increase };
  });
  return { from: previous?.observedAt ?? null, ...current, changes, ...coverage(changes.map(c => c.increase)) };
}

function coverage(values: (number | null)[]) {
  const measured = values.filter((v): v is number => v !== null);
  return {
    compared: measured.length, candidates: values.length,
    observedIncrease: measured.length ? measured.reduce((a, b) => a + b, 0) : null,
  };
}

// Only wholly contained intervals contribute. Failed inventories never establish a baseline.
export function summarize(rows: Inventory[]) {
  let previous: Inventory | undefined;
  const intervals = rows.map(row => {
    const interval = compare(previous, row);
    if (row.complete) previous = row;
    return interval;
  });
  return {
    intervals,
    incomplete: rows.filter(row => !row.complete).length,
    ...coverage(intervals.flatMap(i => i.changes.map(c => c.increase))),
  };
}

export function accountChanges(repositories: Record<string, Inventory[]>) {
  const results = Object.entries(repositories).map(([repository, rows]) =>
    ({ repository, ...summarize(rows) }));
  return {
    repositories: results,
    requestedRepositories: results.length,
    measuredRepositories: results.filter(r => r.compared > 0).length,
    incomplete: results.reduce((sum, r) => sum + r.incomplete, 0),
    ...coverage(results.flatMap(r => r.intervals.flatMap(i => i.changes.map(c => c.increase)))),
  };
}
