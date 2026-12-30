import { partial } from "../../src/server/syncBudget";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Account, Provider } from "../../src/server/providers/types";
import type { GhRepo } from "../../src/types/github";
import { configure, connectivity, forgetOffline, generation, outage, readCache, remember } from "../../src/server/offlineCache";
import { invalidateSession } from "../../src/server/analyticsSession";
import { getReposCached } from "../../src/server/dashboardData";
import { resolveSession } from "../../src/server/analyticsRoute";
import { AppRouter } from "../../src/server/router";
import { registerOffline } from "../../src/server/routes/offline";
import { dayMs } from "../../src/utils/offline";

const config = vi.hoisted(() => ({ DATA_DIR: "", SNAPSHOTS_PATH: "" }));
const mocks = vi.hoisted(() => ({ active: vi.fn(), provider: vi.fn() }));
vi.mock("../../src/server/authProvider", () => ({ getAuthMode: () => "device" }));
vi.mock("../../src/server/config", () => config);
vi.mock("../../src/server/accountStore", () => ({ getActive: mocks.active }));
vi.mock("../../src/server/providers/registry", () => ({ getProviderForAccount: mocks.provider }));
vi.mock("../../src/server/scheduler", () => ({ snapshot: () => ({ ids: ["1", "hidden"], events: [] }) }));

const a = { id: "local", login: "alice", source: "device", providerKind: "github",
  accessToken: "fixture-credential" } as Account;
const rows = [{ id: 1, nameWithOwner: "alice/project", stargazerCount: 0,
  forkCount: 8, forksMissing: true, description: "never store this" }] as GhRepo[];
const identity = vi.fn();
const listRepos = vi.fn();
const p = { kind: "github", config: { baseUrl: "https://api.github.com" }, fetchIdentity: identity,
  listOwners: async () => ({ ok: true, owners: ["alice"] }), listRepos } as unknown as Provider;
const router = new AppRouter();
registerOffline(router);

async function local(path = "") {
  const end = vi.fn();
  const res = { writeHead: vi.fn(), end } as unknown as ServerResponse;
  await router.dispatch({ method: "GET", headers: { "x-gitdeck-local": a.id } } as unknown as IncomingMessage,
    res, new URL("http://localhost/api/offline" + path));
  return JSON.parse(String(end.mock.calls[0][0]));
}

beforeEach(() => {
  config.DATA_DIR = mkdtempSync(join(tmpdir(), "deck-offline-"));
  config.SNAPSHOTS_PATH = join(config.DATA_DIR, "snapshots.json");
  mocks.active.mockResolvedValue(a);
  mocks.provider.mockResolvedValue(p);
  identity.mockReset().mockResolvedValue({ id: 42, login: a.login });
  listRepos.mockReset().mockResolvedValue(rows);
});
afterEach(() => {
  invalidateSession();
  forgetOffline(a.id);
  rmSync(config.DATA_DIR, { recursive: true, force: true });
});

it("reads stale summary and history without network or new samples, then coalesces reconnect", async () => {
  const first = await getReposCached(true);
  if (!first.ok) throw new Error(first.error);
  const date = first.fetchedAt.slice(0, 10);
  const history = "/history?from=" + date + "&to=" + date + "&metric=stars";
  identity.mockRejectedValue(new TypeError("fetch failed"));
  await expect(resolveSession()).rejects.toThrow();
  const calls = identity.mock.calls.length;
  const data = await local();
  expect(data).toMatchObject({ status: "network", ids: ["1"], cached: {
    at: first.fetchedAt, rows: [{ stars: 0, forks: null }] } });
  expect(JSON.stringify(data)).not.toMatch(/fixture-credential|never store/);
  expect((await local(history)).total.value).toBe(0);
  configure(a, 7, true);
  expect((await local()).cached).toBeUndefined();
  expect((await local(history)).total.value).toBe(0);
  expect(identity).toHaveBeenCalledTimes(calls);
  identity.mockResolvedValue({ id: 42, login: a.login });
  await Promise.all([getReposCached(false), getReposCached(false)]);
  expect(listRepos).toHaveBeenCalledTimes(2);
  expect(connectivity(a.id)).toBe("online");
  const file = readdirSync(config.DATA_DIR).find(n => n.endsWith(".history.json"))!;
  expect(JSON.parse(readFileSync(join(config.DATA_DIR, file), "utf8")).repositories["id:1"]).toHaveLength(1);
});

it("rejects foreign, external, rotated, removed and revoked accounts", async () => {
  await getReposCached(true);
  outage(a, "network");
  for (const other of [null, { ...a, id: "bob" }, { ...a, source: "gh-cli" },
    { ...a, ephemeral: true }, { ...a, accessToken: "rotated" }, { ...a, providerKind: "gitlab" }]) {
    mocks.active.mockResolvedValue(other);
    expect((await local()).cached).toBeUndefined();
  }
  mocks.active.mockResolvedValue(a);
  identity.mockResolvedValue({ login: "" });
  expect(await resolveSession()).toBeNull();
  outage(a, "network");
  expect(await local()).toMatchObject({ status: "denied", ids: [] });
  expect(readCache(a).principal).toBeUndefined();
});

it("handles first run, quota, expiration, corruption and reset during refresh", async () => {
  outage(a, "quota");
  expect(await local()).toMatchObject({ status: "quota", ids: [] });
  const epoch = generation(a.id);
  remember(a, p, "42", rows, new Date(Date.now() - 8 * dayMs).toISOString(), epoch);
  expect(readCache(a).cached).toBeUndefined();
  const file = join(config.DATA_DIR, readdirSync(config.DATA_DIR)[0]);
  writeFileSync(file, "{");
  expect(readCache(a).cached).toBeUndefined();
  configure(a, 1, true);
  remember(a, p, "42", rows, new Date().toISOString(), epoch);
  expect(readCache(a)).toEqual({ days: 1 });
  configure(a, 0, false);
  remember(a, p, "42", rows, new Date().toISOString(), generation(a.id));
  expect(readCache(a).cached).toBeUndefined();
});

it("keeps the successful response when a provider returns only a partial page during an outage", async () => {
  await getReposCached(true);
  const saved = readCache(a).cached;
  expect(saved?.rows).toHaveLength(1);
  listRepos.mockImplementationOnce(async () => {
    partial();
    outage(a, "network");
    return [];
  });
  expect((await getReposCached(true)).ok).toBe(false);
  expect((await local()).cached).toEqual(saved);
});
