import { readTrafficHistory, recordTraffic } from "../../src/server/trafficHistory";
import { inventory } from "../../src/utils/downloadHistory";
import { downloads } from "../../src/utils/downloads";
import { readDownloadHistory, recordDownloads } from "../../src/server/downloadHistory";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { link, mkdtemp, readFile, unlink, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bindSession, historyPath, invalidateSession, runSession, sessionRevision } from "../../src/server/analyticsSession";
import type { Account, Provider } from "../../src/server/providers/types";
import type { GhRepo } from "../../src/types/github";
import { attachHistory, readHistory, recordSnapshots } from "../../src/server/snapshots";

const config = vi.hoisted(() => ({ DATA_DIR: "", SNAPSHOTS_PATH: "" }));
vi.mock("../../src/server/config", () => config);
const verify = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../src/server/analyticsRoute", () => ({ verifyPublication: verify }));

beforeEach(async () => {
  config.DATA_DIR = await mkdtemp(join(tmpdir(), "deck-"));
  config.SNAPSHOTS_PATH = join(config.DATA_DIR, "snapshots.json");
});
afterEach(async () => {
  invalidateSession();
  await rm(config.DATA_DIR, { recursive: true, force: true });
});

const today = new Date().toISOString().slice(0, 10);
const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const fresh = (repos: GhRepo[]) => recordSnapshots(repos, new Date().toISOString());
function repo(id = 1) {
  return { id, nameWithOwner: "a/x", stargazerCount: 0, forkCount: 3 } as GhRepo;
}
function session(user: string, fn: () => Promise<void>) {
  const provider = { kind: "github", config: { baseUrl: "https://example.org" } } as Provider;
  return runSession(bindSession({ id: user } as Account, provider, user, sessionRevision()), fn);
}

it("serializes concurrent batches and isolates scopes across session restarts", async () => {
  await session("a", async () => {
    await Promise.all([1, 2, 1].map(id => fresh([repo(id)])));
    await fresh([{ ...repo(2), forksMissing: true }]);
  });
  await session("b", async () => {
    expect(await readHistory(repo(), today, today)).toEqual([]);
  });
  await session("a", async () => {
    const moved = { ...repo(), nameWithOwner: "b/y" };
    expect(await readHistory(moved, today, today)).toMatchObject([{ stars: 0, forks: 3 }]);
    expect(await readHistory(repo(2), today, today)).toMatchObject([{ stars: 0, forks: 3, metrics: { forks: { status: "unavailable" } } }]);
  });
});

it("imports only scoped stable IDs once and preserves the chart contract", () => session("a", async () => {
  const old = { date: yesterday, stars: 2, forks: 1 };
  const path = historyPath(config.SNAPSHOTS_PATH);
  const original = JSON.stringify({ "id:1": [old, null, old], "name:a/x": [old] });
  await writeFile(path, original);
  await writeFile(config.SNAPSHOTS_PATH, JSON.stringify({ "id:2": [old] }));
  await fresh([repo()]);
  await fresh([repo()]);
  const item = repo();
  await attachHistory([item]);
  expect(item.history).toEqual([old, { date: today, stars: 0, forks: 3 }]);
  expect(await readHistory(repo(2), yesterday, today)).toEqual([]);
  expect(await readFile(path, "utf8")).toBe(original);
}));

it("keeps committed data after failed replacement, interrupted writes and invalid input", () => session("a", async () => {
  const legacy = historyPath(config.SNAPSHOTS_PATH);
  const file = legacy.replace(".json", ".history.json");
  await writeFile(legacy, "{");
  await fresh([repo()]);
  expect(await readFile(legacy, "utf8")).toBe("{");
  verify.mockImplementationOnce(() => unlink(file + ".pending"));
  await expect(fresh([repo(2)])).rejects.toMatchObject({ code: "ENOENT" });
  expect((await fresh([{ ...repo(), forkCount: -1 }])).metrics.failed).toBe(1);
  await writeFile(file + ".pending", "{");
  const item = repo();
  await attachHistory([item]);
  expect(item.history).toEqual([{ date: today, stars: 0, forks: 3 }]);
  expect(await readHistory(repo(2), today, today)).toEqual([]);
}));

it("keeps the last successful watcher observation across UTC boundaries and late results", () => session("a", async () => {
  const early = today + "T00:00:00.000Z";
  const late = today + "T00:00:01.000Z";
  await recordSnapshots([{ ...repo(), subscriberCount: 0 }], yesterday + "T23:59:59.999Z");
  await recordSnapshots([{ ...repo(), subscriberCount: 4 }], early);
  await recordSnapshots([{ ...repo(), stargazerCount: 9 }], late);
  await recordSnapshots([repo()], early);
  expect(await readHistory(repo(), yesterday, today)).toMatchObject([
    { date: yesterday, metrics: { watchers: { value: 0 } } },
    { date: today, stars: 9, metrics: { watchers: { observedAt: early, attemptedAt: late, value: 4, status: "unavailable" } } },
  ]);
}));

it("isolates download histories and deduplicates concurrent same-time writes", async () => {
  const save = (id: number, n: number, hour: string) => recordDownloads(repo(id), inventory(downloads([{
    id: 7, published_at: "2020-01-01", assets: [{ id: 1, download_count: n }],
  }]), yesterday + "T" + hour + ":00:00.000Z"));
  const read = () => readDownloadHistory([repo(), repo(2), repo(), repo(3)], yesterday, today);
  await session("a", async () => {
    await Promise.all([save(1, 115, "02"), save(1, 100, "01"), save(1, 115, "02"),
      save(2, 1, "01"), save(2, 6, "02"), save(3, 250, "03")]);
    await recordDownloads(repo(), inventory(null, yesterday + "T02:00:00.000Z"));
  });
  await session("b", async () => {
    expect((await read()).observedIncrease).toBeNull();
  });
  await session("a", async () => {
    const result = await read();
    expect(result).toMatchObject({ observedIncrease: 20, requestedRepositories: 3, measuredRepositories: 2 });
    expect(result.repositories[0].intervals).toHaveLength(2);
    expect((await readDownloadHistory([repo()], today, today)).observedIncrease).toBeNull();
  });
});

it("isolates traffic and keeps valid buckets through independent failures", async () => {
  const observedAt = new Date().toISOString();
  const sample = { observedAt, points: [{ timestamp: yesterday + "T00:00:00Z", count: 4, uniques: 2 }] };
  await session("a", async () => {
    await recordTraffic(repo(), { views: sample });
    await recordTraffic(repo(), { clones: sample, views: { observedAt, points: [] } });
    await recordTraffic(repo(), {});
    const result = await readTrafficHistory(repo(), yesterday, today);
    expect(result.views.total).toBe(4);
    expect(result.clones.total).toBe(4);
    expect((await readTrafficHistory(repo(2), yesterday, today)).views.total).toBeNull();
  });
  await session("b", async () => {
    expect((await readTrafficHistory(repo(), yesterday, today)).clones.total).toBeNull();
  });
});

it("recovers a dead writer without publishing its pending file", () => session("a", async () => {
  await fresh([repo()]);
  const path = historyPath(config.SNAPSHOTS_PATH).replace(".json", ".history.json.pending");
  const marker = path + ".2147483646.orphan";
  await writeFile(marker, "{");
  await link(marker, path);
  await fresh([repo(2)]);
  expect(await readHistory(repo(), today, today)).toHaveLength(1);
  expect(await readHistory(repo(2), today, today)).toHaveLength(1);
}));

it("replays only unfinished sources after a checkpoint and archives dated provider data", () => session("a", async () => {
  const { recover } = await import("../../src/server/recovery");
  const { plan, utc, day } = await import("../../src/utils/recovery");
  const { collectionSummary } = await import("../../src/server/snapshots");
  const now = Date.now();
  const time = new Date(now).toISOString();
  await recordSnapshots([{ ...repo(), stargazerCount: 100 }], new Date(now - 4 * day).toISOString());
  const points = [3, 2, 1].map(n => ({ timestamp: utc(now - n * day) + "T00:00:00Z", count: n, uniques: 1 }));
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/views")) return Response.json({ views: points });
    if (url.endsWith("/clones")) return Response.json({ clones: points });
    if (url.endsWith("/a/x")) return Response.json({ default_branch: "main" });
    if (url.includes("/commits?")) return Response.json([{ sha: "1", commit: { committer: { date: points[0].timestamp } } }]);
    return Response.json([]);
  });
  try {
    const items = [{ ...repo(), stargazerCount: 140 }];
    const state = { work: plan(["1"]), totals: collectionSummary(1, 0) };
    const stop = () => { if (!state.work.pending.includes("views:1")) throw Error("stop"); };
    await expect(recover(items, time, { ...state, save: stop })).rejects.toThrow("stop");
    const restored = structuredClone(state);
    for (let i = 0; i < 2; i++) await recover(items, time, { ...restored, save: () => {} });
    expect(restored.work.pending).toEqual([]);
    expect(restored.work.events?.[0].commits[utc(now - 3 * day)][0]).toBe(1);
    expect(restored.work.intervals[0].change).toBe(40);
    expect(restored.totals.repositories.recorded).toBe(1);
    expect(request.mock.calls.filter(([url]) => String(url).endsWith("/views"))).toHaveLength(1);
    const data = await readTrafficHistory(repo(), utc(now - 3 * day), yesterday);
    expect(data.views.total).toBe(6);
    expect(data.clones.total).toBe(6);
  } finally { request.mockRestore(); }
}));

it("forgets only schedules owned by the removed login", async () => {
  const { forgetSchedules, ownerKey } = await import("../../src/server/scheduleOwner");
  const file = (id: string) => join(config.DATA_DIR, "sync." + ownerKey(id) + ".json");
  for (const id of ["a", "b"]) await writeFile(file(id), JSON.stringify({ owner: ownerKey(id) }));
  forgetSchedules("a");
  await expect(readFile(file("a"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(file("b"), "utf8")).toContain(ownerKey("b"));
});
