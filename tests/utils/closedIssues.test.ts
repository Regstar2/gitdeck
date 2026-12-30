import { expect, it } from "vitest";
import { presetRange, rangeBounds, summarizeClosedIssues } from "../../src/utils/closedIssues";

const range = { start: "2026-12-01", end: "2026-12-07" };

it("uses inclusive UTC calendar dates for all presets and rejects invalid dates", () => {
  const now = new Date("2026-03-01T00:01:00Z");
  expect(presetRange(7, now)).toEqual({ start: "2026-02-23", end: "2026-03-01" });
  expect(presetRange(30, now)).toEqual({ start: "2026-01-31", end: "2026-03-01" });
  expect(presetRange(90, now)).toEqual({ start: "2025-12-02", end: "2026-03-01" });
  expect(rangeBounds({ start: "2026-02-30", end: "2026-03-01" })).toBeNull();
  expect(rangeBounds({ start: "2026-12-08", end: range.end })).toBeNull();
  expect(rangeBounds(range)).toEqual({ from: Date.parse("2026-12-01T00:00:00Z"), until: Date.parse("2026-12-08T00:00:00Z") });
});

it("uses the same scope for totals, breakdown and complete trend, including zero days", () => {
  const groups = [
    { repo: "a/x", status: "complete", days: { "2026-12-01": 3, "2026-12-07": 2 } },
    { repo: "b/y", status: "complete", days: {} },
    { repo: "c/z", status: "complete", days: { "2026-12-01": 10 } },
  ] as const;
  const summary = summarizeClosedIssues(["A/X", "a/x", "b/y"], [...groups], range);
  expect(summary.total).toBe(5);
  expect(summary.rows.map(row => row.count)).toEqual([5, 0]);
  expect(summary.trend.map(row => row.count)).toEqual([3, 0, 0, 0, 0, 0, 2]);
  expect(summarizeClosedIssues(["b/y"], [...groups], range).total).toBe(0);
});

it("does not turn failed or absent repositories into zeros or plot incomplete trends", () => {
  const groups = [{ repo: "a/x", status: "complete", days: { "2026-12-02": 2 } },
    { repo: "b/y", status: "rateLimit", days: {} }] as const;
  const summary = summarizeClosedIssues(["a/x", "b/y", "c/z"], [...groups], range);
  expect(summary).toMatchObject({ total: 2, complete: 1, partial: true, trend: [] });
  expect(summary.rows.map(row => row.count)).toEqual([2, null, null]);
  expect(summarizeClosedIssues(["b/y"], [...groups], range).total).toBeNull();
});
