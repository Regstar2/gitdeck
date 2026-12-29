import { verifyPublication } from "./analyticsRoute";
import { assertCurrent, historyPath, sessionState } from "./analyticsSession";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { GhRepo, SnapshotEntry } from "../types/github";
import { DATA_DIR, SNAPSHOTS_PATH } from "./config";

const MAX_HISTORY_DAYS = 90;
const HISTORY_RESPONSE_DAYS = 30;

type SnapshotsFile = Record<string, SnapshotEntry[]>;

const state = sessionState<{ loaded?: Promise<SnapshotsFile>; writing?: Promise<void> }>(() => ({}));

function loadSnapshots(): Promise<SnapshotsFile> {
  const entry = state.get();
  return entry.loaded ??= readFile(historyPath(SNAPSHOTS_PATH), "utf-8")
    .then(raw => JSON.parse(raw) as SnapshotsFile)
    .catch(() => ({}));
}

async function saveSnapshots(): Promise<void> {
  const entry = state.get();
  const records = await loadSnapshots();
  const write = async () => {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(historyPath(SNAPSHOTS_PATH), JSON.stringify(records));
  };
  entry.writing = (entry.writing ?? Promise.resolve()).then(write, write);
  await entry.writing;
}

export function snapshotKey(repo: Pick<GhRepo, "id" | "nameWithOwner">) {
  return repo.id != null ? "id:" + repo.id : "name:" + repo.nameWithOwner;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function recordSnapshots(repos: GhRepo[]): Promise<void> {
  const snapshot = await loadSnapshots();
  await verifyPublication();
  assertCurrent();
  const today = todayIso();
  let dirty = false;

  for (const repo of repos) {
    const key = snapshotKey(repo);
    if (!snapshot[key]) snapshot[key] = [];
    const list = snapshot[key];
    const last = list[list.length - 1];
    if (last && last.date === today) {
      if (last.stars !== repo.stargazerCount || last.forks !== repo.forkCount) {
        last.stars = repo.stargazerCount;
        last.forks = repo.forkCount;
        dirty = true;
      }
    } else {
      list.push({ date: today, stars: repo.stargazerCount, forks: repo.forkCount });
      if (list.length > MAX_HISTORY_DAYS) list.splice(0, list.length - MAX_HISTORY_DAYS);
      dirty = true;
    }
  }

  if (dirty) await saveSnapshots();
}

export async function attachHistory(repos: GhRepo[]): Promise<void> {
  const snapshot = await loadSnapshots();
  for (const repo of repos) {
    const history = snapshot[snapshotKey(repo)];
    if (history?.length) repo.history = history.slice(-HISTORY_RESPONSE_DAYS);
  }
}
