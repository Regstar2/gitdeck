import { expect, it } from "vitest";
import { buckets, mergeBuckets, series } from "../../src/utils/trafficHistory";

const today = "2026-12-29";
const now = today + "T10:00:00.000Z";
const point = (timestamp: string, count: number) => ({ timestamp, count, uniques: Math.min(count, 2) });

it("revises overlapping UTC days without regressing to a stale observation", () => {
  const before = buckets([point("2026-12-29T01:00:00+02:00", 8)], "2026-12-28T23:30:00.000Z");
  expect(before[0]).toMatchObject({ date: "2026-12-28", partial: true });
  const after = buckets([point("2026-12-28T00:00:00Z", 5), point(now, 0)], now);
  const rows = mergeBuckets(mergeBuckets(before, after, today), before, today);
  expect(rows).toEqual([{ ...after[0], revised: true }, after[1]]);
  expect(rows.map(row => row.partial)).toEqual([false, true]);
});

it("keeps omitted days unknown across gaps and never totals daily uniques", () => {
  const old = buckets([point("2026-12-01T00:00:00Z", 4)], "2026-12-02T00:00:00.000Z");
  const recent = buckets([point("2026-12-27T00:00:00Z", 3), point(now, 0),
    { count: 0, timestamp: "2026-12-28T00:00:00Z" }], now);
  const result = series(mergeBuckets(old, recent, today), "2026-12-01", today, today);
  expect(result).toMatchObject({ total: 7, earliest: "2026-12-01", latest: today, missing: 26, partial: 1 });
  expect(result.daily[1]).toMatchObject({ count: null, gap: "outside-window" });
  expect(result.daily.at(-2)).toMatchObject({ count: null, gap: "unknown" });
  expect(result.daily.at(-1)).toMatchObject({ count: 0, uniques: 0 });
  expect(result).not.toHaveProperty("uniques");
  expect(series([], today, today, today).total).toBeNull();
});
