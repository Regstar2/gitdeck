import { expect, it } from "vitest";
import { downloads } from "../../src/utils/downloads";
import { releaseActivity } from "../../src/utils/releaseActivity";

const now = Date.parse("2026-01-11T00:00:00Z");
const first = { id: 1, published_at: "2026-01-01T00:00:00Z" };
const last = { id: 2, published_at: new Date(now).toISOString(), prerelease: true };
const history = downloads([first, last, { ...last, id: 3, draft: true }]);
const sources = [{ repo: "A", releaseRows: history.releases }];

it("measures gaps only between matching publications including both boundaries", () => {
  const result = releaseActivity(["a"], sources, 11, "all", now);
  expect(result.total).toEqual({ count: 2, interval: 10, age: 0, latest: now });
  expect(result.chart.map(b => b.count)).toEqual([1,0,0,0,0,0,0,0,0,0,1]);
  expect(releaseActivity(["a"], sources, 10, "all", now).total?.count).toBe(1);
  expect(releaseActivity(["a"], sources, 11, "stable", now).total).toMatchObject({ count: 1, age: 10, interval: null });
  expect(releaseActivity(["a"], sources, 11, "pre", now).total?.latest).toBe(now);
  expect(releaseActivity(["a"], sources, 11, "pre", now - 1).total?.count).toBe(0);
});

it("separates invalid history, unavailable repositories and empty histories", () => {
  const bad = downloads([{ id: 4, published_at: null }, { id: 5, published_at: "invalid" }]);
  expect(bad.historyComplete).toBe(false);
  expect(history.historyComplete).toBe(true);
  const result = releaseActivity(["a","b","c","d","e"], [...sources,
    { repo: "b", releaseRows: bad.releases, releaseHistoryComplete: bad.historyComplete },
    { repo: "c", releasesError: "denied" }, { repo: "d", releaseRows: [] },
    { repo: "e", releaseRows: [history.releases[0]] }], 30, "all", now);
  expect(result.partial).toBe(true);
  expect(result.rows.map(r => r.stats?.count)).toEqual([2,0,undefined,0,1]);
  expect(result.rows.map(r => r.empty)).toEqual([false,false,false,true,false]);
  expect(result.total?.count).toBe(3);
  expect(releaseActivity(["c"], [], 7, "all", now).total).toBeNull();
});
