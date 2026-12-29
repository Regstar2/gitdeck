import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { GhRepo } from "../types/github";
import { accountChanges, type Inventory } from "../utils/downloadHistory";
import { count, firstDay, range } from "../utils/history";
import { assertCurrent, currentSession, historyPath } from "./analyticsSession";
import { SNAPSHOTS_PATH } from "./config";
import { stableKey, updateHistoryFile } from "./snapshots";

function location(key: string) {
  if (currentSession()?.provider.kind !== "github") throw new Error("GitHub session required");
  const hash = createHash("sha256").update(key).digest("hex");
  return historyPath(SNAPSHOTS_PATH).replace(/\.json$/, "." + hash + ".downloads.json");
}

function validate(row: Inventory) {
  if (new Date(row.observedAt).toISOString() !== row.observedAt ||
      typeof row.complete !== "boolean" || !Array.isArray(row.assets)) throw new Error("Invalid inventory");
  const ids = new Set<number>();
  let total = 0;
  const assets = row.assets.map(({ releaseId, tag, published, id, name, count: value }) => {
    if (!Number.isSafeInteger(releaseId) || !Number.isSafeInteger(id) || ids.has(id) ||
        typeof tag !== "string" || typeof name !== "string" || !Number.isFinite(published) ||
        (row.complete && value == null)) throw new Error("Invalid asset");
    ids.add(id);
    total += count(value) ?? 0;
    return { releaseId, tag, published, id, name, count: value ?? null };
  });
  if (row.cumulative !== (row.complete ? total : null)) throw new Error("Invalid total");
  return { observedAt: row.observedAt, complete: row.complete, cumulative: row.cumulative, assets };
}

async function load(file: string, key: string): Promise<Inventory[]> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const data = JSON.parse(raw);
  if (data.version !== 1 || data.key !== key || !Array.isArray(data.rows)) throw new Error("Invalid download history");
  const start = firstDay(new Date().toISOString().slice(0, 10));
  let last = "";
  return data.rows.map(validate).filter((row: Inventory) => {
    if (row.observedAt <= last) throw new Error("Invalid observation order");
    last = row.observedAt;
    return last >= start;
  });
}

export async function recordDownloads(repo: GhRepo, sample: Inventory) {
  const key = stableKey(repo);
  if (!key) return false;
  const file = location(key);
  const row = validate(sample);
  const today = new Date().toISOString().slice(0, 10);
  if (row.observedAt < firstDay(today) || row.observedAt.slice(0, 10) > today)
    throw new RangeError("Invalid collection time");
  await updateHistoryFile(file, async () => {
    const rows = await load(file, key);
    const index = rows.findIndex(old => old.observedAt === row.observedAt);
    if (index < 0) rows.push(row);
    else if (!rows[index].complete && row.complete) rows[index] = row;
    rows.sort((a, b) => a.observedAt.localeCompare(b.observedAt));
    return { version: 1, key, rows };
  });
  return true;
}

export async function readDownloadHistory(repos: GhRepo[], from: string, to: string) {
  range([], from, to);
  const histories: Record<string, Inventory[]> = {};
  for (const repo of repos) {
    const key = stableKey(repo);
    if (!key) throw new Error("Stable repository ID required");
    if (histories[key]) continue;
    const rows = await load(location(key), key);
    histories[key] = rows.filter(row => row.observedAt >= from && row.observedAt.slice(0, 10) <= to);
  }
  assertCurrent();
  return accountChanges(histories);
}
