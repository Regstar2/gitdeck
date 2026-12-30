import { expect, it } from "vitest";
import { keys, summarize, sum } from "../../src/utils/reactions";

function item(id: number, count: number, time = 10) {
  return { id, created_at: new Date(time).toISOString(),
    reactions: { ...Object.fromEntries(keys.map(key => [key, 0])), "+1": count, total_count: count } };
}

it("counts each body once and keeps identical IDs on different surfaces distinct", () => {
  const pr = { ...item(2, 2), pull_request: {} };
  const bodies = [item(1, 3), pr, pr];
  const result = sum([summarize("issues", bodies, 10, 20).counts,
    summarize("pulls", bodies, 10, 20).counts, summarize("comments", [item(1, 1)], 10, 20).counts]);
  expect(result).toEqual([6, 0, 0, 0, 0, 0, 0, 0]);
});

it("uses a half-open creation window and skips draft releases", () => {
  const rows = [item(1, 3, 9), item(2, 1), item(3, 2, 19), item(4, 4, 20), { ...item(5, 6), draft: true }];
  expect(summarize("releases", rows, 10, 20).counts?.[0]).toBe(3);
});

it("distinguishes missing and inconsistent summaries from measured zeros", () => {
  const missing = { ...item(1, 1), reactions: undefined };
  expect(summarize("comments", [missing], 0, 20).counts).toBeNull();
  const bad = item(2, 2);
  bad.reactions.total_count++;
  expect(summarize("reviews", [bad, item(3, 0)], 0, 20)).toMatchObject({
    partial: true, counts: keys.map(() => 0),
  });
  expect(sum([null])).toBeNull();
});
