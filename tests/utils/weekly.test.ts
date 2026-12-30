import { expect, it } from "vitest";
import { activityCells, cell, historyCell, total, week } from "../../src/utils/weekly";
import { report, type Series } from "../../src/utils/historyReport";
import { day, utc } from "../../src/utils/recovery";

const monday = Date.parse("2026-01-05T00:00:00Z");
const period = week(monday, false);

it("uses UTC Mondays across year boundaries and marks Sunday incomplete", () => {
  expect(period).toMatchObject({ from: "2025-12-29", to: "2026-01-04", prior: "2025-12-22", until: monday });
  expect(week(monday - 1, true)).toMatchObject({ current: true, from: period.from, to: period.to });
  expect(week(monday, true).from).toBe("2026-01-05");
});

it("uses observed events, including zero, and suppresses incomplete comparisons", () => {
  const data = { limited: false, branch: "main", commits: null,
    tickets: { [period.from]: [0,2,1,3,4], [period.prior]: [0,1,0,2,0], "2026-01-05": [0,10,10,10,10] } };
  expect(activityCells(data, period)).toEqual([cell(null), cell(2,1), cell(1,0), cell(3,2), cell(4,0)]);
  expect(activityCells(data, week(monday - 1, true))[1]).toEqual(cell(2));
});

it("compares within-week gauge changes, never missing or partial baselines", () => {
  const series: Series = new Map();
  const measure = () => {
    const r = report("stars", [series], period.from, period.to, period.prior);
    return historyCell(r.total, r.previous!, true);
  };
  expect(measure()).toEqual(cell(null, null, true));
  for (let i = 1; i <= 14; i++) {
    series.set(utc(monday - i * day), { value: i <= 7 ? 100 - i : 2 * i, at: null });
    if (i === 1) expect(measure().value).toBeNull();
    if (i === 7) expect(measure()).toEqual(cell(6));
  }
  expect(measure()).toEqual(cell(6, -12));
  series.delete(period.prior);
  expect(measure()).toEqual(cell(6));
});

it("requires the same full selected scope for totals and previous values", () => {
  expect(total([cell(1, 0), cell(2)])).toEqual(cell(3));
  expect(total([cell(0), cell(null)])).toEqual(cell(null));
  expect(total([cell(0,0)])).toEqual(cell(0,0));
});