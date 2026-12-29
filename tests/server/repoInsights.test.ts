import { expect, it, vi } from "vitest";
import { getRepoInsightsCached } from "../../src/server/repoInsights";
import { ghApiJson, restApiPaginate } from "../../src/server/githubClient";

const save = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../src/server/downloadHistory", () => ({ recordDownloads: save }));
vi.mock("../../src/server/analyticsRoute", () => ({ withAnalytics: (job: () => unknown) => job() }));
vi.mock("../../src/server/githubClient", () => ({ ghApiJson: vi.fn(), restApiPaginate: vi.fn() }));
vi.mock("../../src/server/securityAlerts", () => ({
  fetchRepoSecuritySummary: async () => ({ totalOpen: 2, unavailable: false }),
}));
vi.mock("../../src/server/dashboardData", () => ({
  getReposCached: async () => ({ ok: true, repos: [{ nameWithOwner: "a/b" }] }),
  getIssuesCached: async () => ({ ok: true, issues: [] }),
}));

async function insight() {
  const result = await getRepoInsightsCached(true);
  if (!result.ok) throw new Error("Missing insights");
  return result.insights[0];
}

it("preserves measured zeros and empty release history", async () => {
  vi.mocked(ghApiJson).mockResolvedValueOnce({ ok: true, data: { count: 0, uniques: 0 } });
  vi.mocked(restApiPaginate).mockResolvedValueOnce({ ok: true, data: [] });
  expect(await insight()).toMatchObject({
    viewsCount: 0, viewsUniques: 0, totalDownloads: 0, recentDownloads: 0, releaseCount: 0,
  });
});

it("keeps downloads when traffic access is denied", async () => {
  vi.mocked(ghApiJson).mockResolvedValueOnce({ ok: false, status: 403, error: "private details" });
  vi.mocked(restApiPaginate).mockResolvedValueOnce({
    ok: true, data: [{ id: 1, published_at: new Date().toISOString(), assets: [{ id: 2, download_count: 42 }] }],
  });
  const result = await insight();
  expect(result).toMatchObject({
    viewsCount: null, viewsUniques: null, viewsError: "denied", totalDownloads: 42, recentDownloads: 42, releaseCount: 1,
  });
  expect(JSON.stringify(result)).not.toContain("private details");
});

it("keeps traffic and security after a rejected release request", async () => {
  vi.mocked(ghApiJson).mockResolvedValueOnce({ ok: true, data: { count: 350, uniques: 60 } });
  vi.mocked(restApiPaginate).mockRejectedValueOnce(new Error("network"));
  expect(await insight()).toMatchObject({
    viewsCount: 350, viewsUniques: 60, securityAlertsCount: 2, releasesError: "failed",
    totalDownloads: null, recentDownloads: null, releaseCount: null, opportunities: [],
  });
});

it("withholds download totals after rate limiting", async () => {
  vi.mocked(ghApiJson).mockResolvedValueOnce({ ok: true, data: { count: 10 } });
  vi.mocked(restApiPaginate).mockResolvedValueOnce({ ok: false, status: 429, error: "limited" });
  expect(await insight()).toMatchObject({ viewsCount: 10, totalDownloads: null, recentDownloads: null });
});

it("caches daily traffic and refreshes clones independently from failed views", async () => {
  const api = vi.mocked(ghApiJson);
  const views = [{ timestamp: "2026-12-28T00:00:00Z", count: 30 }];
  api.mockResolvedValueOnce({ ok: true, data: { count: 30, views } })
    .mockRejectedValueOnce(new Error("network"));
  vi.mocked(restApiPaginate).mockResolvedValue({ ok: true, data: [] });
  expect(await insight()).toMatchObject({ viewDays: views, clonesError: "failed" });
  const writes = save.mock.calls.length;
  expect(save).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ complete: true, cumulative: 0 }));
  const calls = api.mock.calls.length;
  await getRepoInsightsCached(false);
  expect(api).toHaveBeenCalledTimes(calls);
  expect(save).toHaveBeenCalledTimes(writes);
  api.mockResolvedValueOnce({ ok: false, status: 403, error: "private" })
    .mockResolvedValueOnce({ ok: true, data: { count: 0, uniques: 0, clones: [] } });
  expect(await insight()).toMatchObject({ viewsError: "denied", clonesCount: 0, cloneDays: [] });
  expect(api).toHaveBeenLastCalledWith("/repos/a/b/traffic/clones");
});
