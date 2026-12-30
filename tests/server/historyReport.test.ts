import { expect, it, vi } from "vitest";
import { historyReport } from "../../src/server/historyReport";
import { sendJson } from "../../src/server/http";
import type { RouteContext } from "../../src/server/router";
import { loadSnapshots } from "../../src/server/snapshots";
import { utc } from "../../src/utils/recovery";

vi.mock("../../src/server/http", () => ({ sendJson: vi.fn() }));
vi.mock("../../src/server/analyticsSession", () => ({ assertCurrent: vi.fn() }));
vi.mock("../../src/server/snapshots", () => ({ loadSnapshots: vi.fn() }));

it("rejects foreign IDs before reading and excludes other stored IDs from totals", async () => {
  const date = utc(Date.now());
  const url = new URL("http://localhost/api/analytics-history?metric=stars&from=" + date + "&to=" + date);
  const ctx = { url, res: {} } as RouteContext;
  url.searchParams.set("id", "other");
  await historyReport(ctx, ["mine"], []);
  expect(sendJson).toHaveBeenCalledWith(ctx.res, 400, expect.anything());
  expect(loadSnapshots).not.toHaveBeenCalled();
  url.searchParams.delete("id");
  const row = { date, observedAt: null, stars: 4, forks: null };
  vi.mocked(loadSnapshots).mockResolvedValue({ "id:mine": [row], "id:other": [row] });
  await historyReport(ctx, ["mine"], []);
  expect(sendJson).toHaveBeenLastCalledWith(ctx.res, 200, expect.objectContaining({
    ids: ["mine"], total: expect.objectContaining({ value: 4 }),
  }));
});
