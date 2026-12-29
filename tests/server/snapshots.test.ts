import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, unlink, rm, writeFile } from "node:fs/promises";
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
function repo(id = 1) {
  return { id, nameWithOwner: "a/x", stargazerCount: 0, forkCount: 3 } as GhRepo;
}
function session(user: string, fn: () => Promise<void>) {
  const provider = { kind: "github", config: { baseUrl: "https://example.org" } } as Provider;
  return runSession(bindSession({ id: user } as Account, provider, user, sessionRevision()), fn);
}

it("serializes concurrent batches and isolates scopes across session restarts", async () => {
  await session("a", async () => {
    await Promise.all([1, 2, 1].map(id => recordSnapshots([repo(id)])));
    await recordSnapshots([{ ...repo(2), forksMissing: true }]);
  });
  await session("b", async () => {
    expect(await readHistory(repo(), today, today)).toEqual([]);
  });
  await session("a", async () => {
    const moved = { ...repo(), nameWithOwner: "b/y" };
    expect(await readHistory(moved, today, today)).toMatchObject([{ stars: 0, forks: 3 }]);
    expect(await readHistory(repo(2), today, today)).toMatchObject([{ stars: 0, forks: null }]);
  });
});

it("imports only scoped stable IDs once and preserves the chart contract", () => session("a", async () => {
  const old = { date: yesterday, stars: 2, forks: 1 };
  const path = historyPath(config.SNAPSHOTS_PATH);
  const original = JSON.stringify({ "id:1": [old, null, old], "name:a/x": [old] });
  await writeFile(path, original);
  await writeFile(config.SNAPSHOTS_PATH, JSON.stringify({ "id:2": [old] }));
  await recordSnapshots([repo()]);
  await recordSnapshots([repo()]);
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
  await recordSnapshots([repo()]);
  expect(await readFile(legacy, "utf8")).toBe("{");
  verify.mockImplementationOnce(() => unlink(file + ".pending"));
  await expect(recordSnapshots([repo(2)])).rejects.toMatchObject({ code: "ENOENT" });
  await expect(recordSnapshots([{ ...repo(), forkCount: -1 }])).rejects.toThrow();
  await writeFile(file + ".pending", "{");
  const item = repo();
  await attachHistory([item]);
  expect(item.history).toEqual([{ date: today, stars: 0, forks: 3 }]);
  expect(await readHistory(repo(2), today, today)).toEqual([]);
}));
