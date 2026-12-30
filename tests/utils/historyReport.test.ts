import { expect, it } from "vitest";
import { historyCsv, report, selection, type Series } from "../../src/utils/historyReport";
import { day, utc } from "../../src/utils/recovery";
import { mergeBuckets } from "../../src/utils/trafficHistory";

const date = (i: number) => utc(Date.parse("2024-02-28") + i * day);
function series(values: number[]): Series {
  return new Map(values.map((value, i) => [date(i), { value, at: date(i) + "T12:00:00Z" }]));
}

it("uses the last gauge and observed net across leap day", () => {
  const data = report("stars", [series([100, 105, 107])], date(0), date(2), null);
  expect(data.rows.map(r => r.value)).toEqual([100, 105, 107]);
  expect(data.total).toMatchObject({ net: 7, value: 107, partial: false });
});

it("adds traffic only on shared dates and suppresses incomplete comparisons", () => {
  const a = series([10, 20, 30, 45]);
  expect(report("views", [a], date(2), date(3), date(0))).toMatchObject({
    total: { value: 75 }, difference: 45 });
  const b = series([1, 2, 3]);
  const data = report("views", [a, b], date(2), date(3), date(0));
  expect(data.total).toMatchObject({ partial: true, value: 33, missing: [date(3)] });
  expect(data.difference).toBeNull();
  expect(historyCsv({ ...data, ids: ["1", "2"] })).toContain('"2024-03-02","missing"');
});

it("rejects foreign selections, impossible dates, reversed and out-of-retention ranges", () => {
  const parse = (from: string, to: string, id = "1") =>
    selection(new URLSearchParams({ from, to, metric: "stars", id }), ["1"], date(399));
  expect(parse(date(0), date(399))?.ids).toEqual(["1"]);
  expect(parse(date(0), date(1), "2")).toBeNull();
  expect(parse("2024-02-30", date(3))).toBeNull();
  expect(parse(date(1), date(0))).toBeNull();
  expect(parse(date(-1), date(1))).toBeNull();
  expect(parse(date(1), date(400))).toBeNull();
});

it("clips Monday weeks and months and bounds a 40k observation account", () => {
  const sources = Array.from({ length: 100 }, () => series(Array(400).fill(2)));
  const data = report("views", sources, date(0), date(399), null);
  expect(data.rows.length).toBeLessThanOrEqual(15);
  expect(data.rows[0]).toMatchObject({ from: date(0), to: date(1), value: 400 });
  expect(data.total.value).toBe(80000);
  expect(report("stars", sources, date(0), date(89), null).rows[0].to).toBe("2024-03-03");
  expect(report("stars", [new Map()], date(0), date(1), null).total.value).toBeNull();
});

it("preserves observed counter intervals without interpolating or mixing starts", () => {
  const a: Series = new Map([[date(2), { start: date(0), at: date(2), value: 7 }]]);
  const b: Series = new Map([[date(2), { start: date(1), at: date(2), value: 3 }]]);
  const run = (sources: Series[]) => report("downloads", sources, date(0), date(2), null);
  expect(run([a]).rows.map(r => r.value)).toEqual([null, null, 7]);
  expect(run([a]).rows[2].start).toBe(date(0));
  expect(run([a, b]).total.value).toBeNull();
});

it("remembers corrected daily traffic", () => {
  const old = { date: date(0), count: 4, uniques: 1, partial: false, observedAt: date(1) };
  expect(mergeBuckets([old], [{ ...old, count: 5, observedAt: date(2) }], date(2))[0].revised).toBe(true);
});
