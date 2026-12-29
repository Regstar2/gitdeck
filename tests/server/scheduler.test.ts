import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { Schedule, startScheduler, validConfig } from "../../src/server/scheduler";
import { collectDailySnapshots } from "../../src/server/dashboardData";
import { sessionRevision } from "../../src/server/analyticsSession";

vi.mock("../../src/server/dashboardData", () => ({ collectDailySnapshots: vi.fn() }));
vi.mock("../../src/server/analyticsRoute", () => ({ withAnalytics: (job: () => unknown) => job() }));
vi.mock("../../src/server/analyticsSession", () => ({
  currentSession: () => ({ provider: { kind: "github", config: { baseUrl: "https://api.github.com" } } }),
  sessionRevision: vi.fn(() => 0),
  historyPath: () => join(dir, String(sessionRevision())),
  sessionState: (create: () => object) => {
    const sessions = new Map();
    return { get() {
      const key = sessionRevision();
      if (!sessions.has(key)) sessions.set(key, create());
      return sessions.get(key);
    } };
  },
}));
let dir: string;
const status = () => ({ running: false, incomplete: false, reason: null, retryAt: null, coverage: undefined });
vi.mock("../../src/server/syncBudget", () => ({ budget: () => ({ status }) }));
const counts = { requested: 2, recorded: 1, failed: 1, unavailable: 0 };
const partial = { repositories: counts, metrics: counts };
afterEach(() => { vi.useRealTimers(); });

it("runs at startup and daily without requests, detaches on account change and stops", async () => {
  vi.useFakeTimers();
  dir = mkdtempSync(join(tmpdir(), "gitdeck-sync-"));
  writeFileSync(join(dir, "0"), JSON.stringify({ enabled: true, ids: ["11"] }));
  const collect = vi.mocked(collectDailySnapshots);
  collect.mockResolvedValueOnce(partial).mockImplementation(() => new Promise(() => {}));
  const stop = startScheduler();
  try {
    await vi.advanceTimersByTimeAsync(86399999);
    expect(collect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(collect).toHaveBeenCalledTimes(2);
    vi.mocked(sessionRevision).mockReturnValue(1);
    await vi.advanceTimersByTimeAsync(60000);
    expect(collect.mock.calls[1][1]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(86400000);
    expect(collect).toHaveBeenCalledTimes(2);
  } finally { stop(); rmSync(dir, { recursive: true }); }
});

it("keeps manual sync available while disabled, coalesces and reports partial results", async () => {
  const job = new Schedule({ enabled: false, ids: ["1", "2"] });
  const collect = vi.fn(async () => partial);
  job.start(false, collect, status);
  job.start(true, collect, () => ({ ...status(), retryAt: Date.now() + 1000 }));
  expect(collect).not.toHaveBeenCalled();
  const work = job.start(true, collect, status);
  job.start(true, collect, status);
  await work;
  expect(collect).toHaveBeenCalledTimes(1);
  expect(job.reason).toBe("partial");
  expect(job.collected).toBeTruthy();
  expect(job.due()).toBeNull();
  const previous = job.collected;
  await job.start(true, async () => { throw Error(); }, status);
  expect(job.reason).toBe("failed");
  expect(job.collected).toBe(previous);
});

it("requires a bounded explicit selection", () => {
  for (const ids of [[], ["1", "1"], ["*"], Array.from({ length: 101 }, (_, i) => String(i))])
    expect(validConfig({ enabled: true, ids })).toBe(false);
});
