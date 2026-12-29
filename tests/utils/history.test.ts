import { expect, it } from "vitest";
import { decode, firstDay, range } from "../../src/utils/history";

it("keeps exactly 400 inclusive UTC days and rejects unbounded or invalid queries", () => {
  const end = "2026-02-04";
  const start = "2025-01-01";
  expect(firstDay(end)).toBe(start);
  const rows = ["2024-12-31", start, end].map(date => ({ date, stars: 0, forks: null, observedAt: null }));
  const kept = decode({ "id:1": rows }, false, end)["id:1"];
  expect(range(kept, start, end)).toEqual(rows.slice(1));
  expect(range(kept, end, end)).toEqual(rows.slice(2));
  expect(() => range([], "2024-12-31", end)).toThrow();
  expect(() => range([], end, start)).toThrow();
  expect(() => range([], "2025-02-29", end)).toThrow();
  expect(() => decode({ "id:1": [null] }, false, end)).toThrow();
});
