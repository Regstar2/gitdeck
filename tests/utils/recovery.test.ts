import { expect, it } from "vitest";
import { missingTraffic, observe, plan } from "../../src/utils/recovery";
import { series, mergeBuckets, buckets } from "../../src/utils/trafficHistory";

it("keeps a single observed interval, recovers three dated buckets and never fills gauges", () => {
  const work = plan(["7"]);
  const rows = [100, 140].map((stars, i) => ({ stars, forks: null, observedAt: null, date: "2026-01-0" + (1 + i * 4) }));
  observe(work, "7", rows, "2026-01-05");
  observe(work, "7", rows, "2026-01-05");
  expect(work.intervals.map(i => i.change)).toEqual([40]);
  expect(rows).toHaveLength(2);
  expect(work.gaps).toMatchObject([{ from: "2026-01-02", to: "2026-01-04", expired: true }]);
  const data = buckets([2, 3, 4].map(d => ({ timestamp: "2026-01-0" + d + "T00:00:00Z",
    count: d, uniques: 1 })), "2026-01-05T00:00:00Z");
  const history = series(mergeBuckets(data, data, "2026-01-05"), "2026-01-02", "2026-01-04", "2026-01-05");
  missingTraffic(work, "7", "views", history.daily, "2026-01-05");
  expect(history.total).toBe(9);
  expect(work.gaps).toHaveLength(1);
});

it("separates expired dates from unknown days in the provider window", () => {
  const work = plan(["7"]);
  const rows = series([], "2026-01-01", "2026-01-19", "2026-01-20").daily;
  for (let n = 0; n < 2; n++) missingTraffic(work, "7", "clones", rows, "2026-01-20");
  expect(work.gaps).toMatchObject([{ to: "2026-01-06", expired: true }, { from: "2026-01-07", expired: false }]);
});
