import { randomUUID } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { link, readdir, stat, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import type { GhRepo, SnapshotEntry } from "../types/github";
import { firstDay, decode, range, mergeDaily, names, type History } from "../utils/history";
import { verifyPublication } from "./analyticsRoute";
import { assertCurrent, historyPath } from "./analyticsSession";
import { DATA_DIR, SNAPSHOTS_PATH } from "./config";

export function snapshotKey(repo: Pick<GhRepo, "id" | "nameWithOwner">) {
  return repo.id != null ? "id:" + repo.id : "name:" + repo.nameWithOwner;
}

export function stableKey(repo: GhRepo) {
  if (typeof repo.id === "number" && (!Number.isSafeInteger(repo.id) || repo.id <= 0)) return;
  const key = snapshotKey(repo);
  if (/^id:[A-Za-z0-9_+=/-]+$/.test(key)) return key;
}

function paths() {
  const legacy = historyPath(SNAPSHOTS_PATH);
  return { legacy, file: legacy.replace(/\.json$/, ".history.json") };
}

async function read(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function loadSnapshots(today: string): Promise<History> {
  const { file, legacy } = paths();
  const raw = await read(file);
  if (raw !== undefined) {
    const data = JSON.parse(raw);
    if (data.version !== 1) throw new Error("Unsupported history version");
    return decode(data.repositories, false, today);
  }
  const old = await read(legacy);
  if (old === undefined) return {};
  try {
    return decode(JSON.parse(old), true, today);
  } catch {
    // The original scoped file stays untouched for manual recovery.
    return {};
  }
}

async function acquire(path: string) {
  // A hard link identifies the writer even if the process dies during a write.
  const owner = path + "." + process.pid + "." + randomUUID();
  const handle = await open(owner, "wx", 0o600);
  try {
    for (let attempt = 0; ; attempt++) {
      assertCurrent();
      try {
        await link(owner, path);
        return { handle, owner };
      } catch (error) {
        if (["EPERM", "ENOTSUP", "EOPNOTSUPP"].includes((error as NodeJS.ErrnoException).code ?? "")) {
          const direct = await open(path, "wx", 0o600);
          await handle.close();
          return { handle: direct, owner };
        }
        if ((error as NodeJS.ErrnoException).code !== "EEXIST" || attempt >= 40) throw error;
        if (!attempt) await recoverWriter(path);
        await delay(25);
      }
    }
  } catch (error) {
    await handle.close();
    await unlink(owner).catch(() => undefined);
    throw error;
  }
}

async function recoverWriter(path: string) {
  const prefix = basename(path) + ".";
  for (const name of await readdir(dirname(path))) {
    if (!name.startsWith(prefix)) continue;
    const pid = Number(name.slice(prefix.length).split(".")[0]);
    if (!Number.isSafeInteger(pid) || pid <= 0) continue;
    try { process.kill(pid, 0); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") continue;
      const owner = join(dirname(path), name);
      // Claim this specific orphan before removing its link. Never steal a live writer.
      const claimed = owner + "." + randomUUID() + ".claimed";
      if (name.endsWith(".claimed")) continue;
      try {
        await rename(owner, claimed);
        const a = await stat(claimed, { bigint: true });
        const b = await stat(path, { bigint: true });
        if (a.ino && a.ino === b.ino && a.dev === b.dev) await unlink(path);
      } catch { /* Another process may already have reclaimed it. */ }
      finally { await unlink(claimed).catch(() => undefined); }
    }
  }
}

export async function recordSnapshots(repos: GhRepo[], observedAt: string, missing = 0) {
  const { file } = paths();
  const date = observedAt.slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  if (new Date(observedAt).toISOString() !== observedAt || date > today || date < firstDay(today))
    throw new RangeError("Invalid collection time");
  const result = collectionSummary(repos.length + missing, missing);
  await updateHistoryFile(file, async () => {
    const repositories = await loadSnapshots(new Date().toISOString().slice(0, 10));
    for (const repo of repos) {
      const key = stableKey(repo);
      if (!key) {
        result.repositories.unavailable++;
        result.metrics.unavailable += names.length;
        continue;
      }
      const totals = mergeDaily(repositories, key, observedAt, {
        stars: repo.starsMissing ? null : repo.stargazerCount,
        forks: repo.forksMissing ? null : repo.forkCount,
        watchers: repo.subscriberCount, openIssues: repo.openIssueCount,
        openPRs: repo.openPrCount, releases: repo.releaseTotal,
      });
      for (const status of ["recorded", "unavailable", "failed"] as const) {
        result.metrics[status] += totals[status];
        if (totals[status]) result.repositories[status]++;
      }
    }
    return { version: 1, repositories };
  });
  return result;
}

export async function updateHistoryFile(file: string, update: () => Promise<unknown>) {
  await mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  // Exclusive creation serializes read/modify/rename across backend processes.
  const pending = file + ".pending";
  const { handle, owner } = await acquire(pending);
  try {
    try {
      await handle.writeFile(JSON.stringify(await update()));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await verifyPublication();
    assertCurrent();
    await rename(pending, file);
  } catch (error) {
    await unlink(pending).catch(() => undefined);
    throw error;
  }
}

export async function readHistory(repo: GhRepo, from: string, to: string) {
  const history = await loadSnapshots(new Date().toISOString().slice(0, 10));
  assertCurrent();
  const key = stableKey(repo);
  return range(key ? history[key] ?? [] : [], from, to);
}

export async function attachHistory(repos: GhRepo[]): Promise<void> {
  const history = await loadSnapshots(new Date().toISOString().slice(0, 10));
  assertCurrent();
  for (const repo of repos) {
    const key = stableKey(repo);
    const rows = key ? history[key] : undefined;
    const chart = rows && rows.filter((row): row is typeof row & SnapshotEntry =>
      row.stars !== null && row.forks !== null
    ).slice(-30).map(({ date, stars, forks }) => ({ date, stars, forks }));
    if (chart?.length) repo.history = chart;
    else delete repo.history;
  }
}

export function collectionSummary(requested: number, failed: number) {
  const totals = (n: number) => ({ requested: requested * n, failed: failed * n, recorded: 0, unavailable: 0 });
  return { repositories: totals(1), metrics: totals(names.length) };
}
