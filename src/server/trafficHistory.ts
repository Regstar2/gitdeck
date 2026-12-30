import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { GhRepo } from "../types/github";
import { buckets, mergeBuckets, series, type Bucket, type Metric } from "../utils/trafficHistory";
import { assertCurrent, currentSession, historyPath } from "./analyticsSession";
import { SNAPSHOTS_PATH } from "./config";
import { stableKey, updateHistoryFile } from "./snapshots";

function location(key: string) {
  if (currentSession()?.provider.kind !== "github") throw new Error("GitHub session required");
  const hash = createHash("sha256").update(key).digest("hex");
  return historyPath(SNAPSHOTS_PATH).replace(/\.json$/, "." + hash + ".traffic.json");
}

async function load(file: string, key: string, today: string): Promise<Record<Metric, Bucket[]>> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { views: [], clones: [] };
    throw error;
  }
  const data = JSON.parse(raw);
  if (data.version !== 1 || data.key !== key) throw new Error("Invalid traffic history");
  function decode(rows: Bucket[]) {
    return mergeBuckets([], rows.map(row => {
      if (new Date(row.observedAt).toISOString() !== row.observedAt) throw new Error("Invalid timestamp");
      const [value] = buckets([{ ...row, timestamp: row.date + "T00:00:00Z" }], row.observedAt);
      if (!value || value.date !== row.date) throw new Error("Invalid traffic bucket");
      return row.revised === true ? { ...value, revised: true } : value;
    }), today);
  }
  return { views: decode(data.views), clones: decode(data.clones) };
}

export async function recordTraffic(repo: GhRepo, samples: Partial<Record<Metric, { points: unknown; observedAt: string }>>) {
  const key = stableKey(repo);
  if (!key) return;
  const parse = (metric: Metric) => {
    const sample = samples[metric];
    return sample ? buckets(sample.points, sample.observedAt) : [];
  };
  const views = parse("views");
  const clones = parse("clones");
  if (!views.length && !clones.length) return;
  const file = location(key);
  await updateHistoryFile(file, async () => {
    const today = new Date().toISOString().slice(0, 10);
    const old = await load(file, key, today);
    return { version: 1, key, views: mergeBuckets(old.views, views, today),
      clones: mergeBuckets(old.clones, clones, today) };
  });
}

export async function readTrafficHistory(repo: GhRepo, from: string, to: string) {
  const key = stableKey(repo);
  if (!key) throw new Error("Stable repository ID required");
  const today = new Date().toISOString().slice(0, 10);
  const rows = await load(location(key), key, today);
  assertCurrent();
  return { key, views: series(rows.views, from, to, today), clones: series(rows.clones, from, to, today) };
}
