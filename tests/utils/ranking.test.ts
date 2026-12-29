import { expect, it } from "vitest";
import { rank, difference } from "../../src/utils/ranking";

it("orders measured values first, then partial observations and missing data", () => {
  const rows = [{ name: "x", value: null }, { name: "z", value: 0 },
    { name: "p", value: 99, partial: true }, { name: "b", value: 5 }, { name: "a", value: 5 }];
  expect(rank(rows, true).map(r => r.name)).toEqual(["z", "a", "b", "p", "x"]);
  expect(rank(rows, false).map(r => r.name)).toEqual(["a", "b", "z", "p", "x"]);
});

const first = { value: 4, unit: "views", window: "14d" };
it("computes signed changes without inventing growth from zero", () => {
  expect(difference(first, { ...first, value: 6 })).toEqual({ delta: 2, percent: 0.5 });
  expect(difference(first, { ...first, value: 3 })).toEqual({ delta: -1, percent: -0.25 });
  expect(difference({ ...first, value: 0 }, first)).toEqual({ delta: 4, percent: null });
});

it("rejects incomplete or incompatible observations", () => {
  expect(difference(undefined, first)).toBeNull();
  for (const change of [{ value: null }, { partial: true }, { window: "lifetime" },
    { unit: "clones" }, { value: NaN }, { value: -1 }]) {
    expect(difference(first, { ...first, ...change })).toBeNull();
  }
});
