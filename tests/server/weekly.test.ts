import { expect, it, vi } from "vitest";
import { weekly } from "../../src/server/weekly";
import { sendJson } from "../../src/server/http";
import { restApi } from "../../src/server/githubClient";
import type { RouteContext } from "../../src/server/router";
import { utc } from "../../src/utils/recovery";

vi.mock("../../src/server/http", () => ({ sendJson: vi.fn() }));
vi.mock("../../src/server/analyticsSession", () => ({
  currentSession: () => ({ publicId: "active" }), assertCurrent: vi.fn(),
}));
vi.mock("../../src/server/githubClient", () => ({ restApi: vi.fn() }));
vi.mock("../../src/server/historyReport", () => ({ readMetric: async () => ({}) }));
vi.mock("../../src/server/snapshots", () => ({ loadSnapshots: async () => ({
  "id:foreign": [{ date: utc(Date.now()), stars: 900 }], "name:a/b": [{ stars: 800 }],
}) }));
vi.mock("../../src/server/activity", () => ({ collect: async () => ({ commits: {}, tickets: {} }) }));
vi.mock("../../src/server/reactions", () => ({ collectReactions: async () => [] }));
vi.mock("../../src/server/securityAlerts", () => ({ openSecurityPaths: async () => [] }));
vi.mock("../../src/server/syncBudget", () => ({ providerRead: vi.fn() }));

it("rejects stale sessions and mismatched repository IDs before including data", async () => {
  const url = new URL("http://localhost/api/analytics-history?weekly=1&repo=a/b&id=one&today=" + utc(Date.now()));
  const ctx = { url, res: {} } as RouteContext;
  await weekly(ctx, []);
  expect(restApi).not.toHaveBeenCalled();
  expect(sendJson).toHaveBeenLastCalledWith(ctx.res, 409, { ok: false });
  url.searchParams.set("session", "active");
  const response = { ok: true as const, data: { full_name: "a/b", node_id: "two", id: 2 } };
  vi.mocked(restApi).mockResolvedValueOnce(response);
  await weekly(ctx, []);
  expect(sendJson).toHaveBeenLastCalledWith(ctx.res, 403, { ok: false });
  url.searchParams.set("id", "two");
  vi.mocked(restApi).mockResolvedValueOnce(response).mockResolvedValue({ ok: false, error: "missing", status: 403 });
  await weekly(ctx, []);
  const body = vi.mocked(sendJson).mock.calls.at(-1)![2] as { values: { value: number | null }[] };
  expect(body.values[0].value).toBe(0);
  expect(body.values[8].value).toBeNull();
  expect(restApi).toHaveBeenCalledWith("/repos/a/b");
});