import { expect, it } from "vitest";
import { downloads } from "../../src/utils/downloads";
import { inventory, summarize } from "../../src/utils/downloadHistory";

function sample(day: number, values: number[], start = 1) {
  return inventory(downloads([{
    id: 8, tag_name: "v" + day, published_at: "2025-01-01",
    assets: values.map((download_count, i) => ({ id: start + i, name: "app", download_count })),
  }]), new Date(Date.UTC(2026, 0, day)).toISOString());
}

it("separates a lifetime baseline from measured increases and zeros", () => {
  const result = summarize([sample(5, [100]), sample(6, [115]), sample(7, [115])]);
  expect(result.intervals.map(i => i.observedIncrease)).toEqual([null, 15, 0]);
  expect(result.intervals[0].assets[0].tag).toBe("v5");
  expect(result.intervals[2].cumulative).toBe(115);
});

it("keeps a Monday to Thursday interval across incomplete pagination", () => {
  const monday = sample(5, [250]);
  const thursday = sample(8, [280]);
  const result = summarize([monday, inventory(null, sample(6, []).observedAt), thursday]);
  expect(result).toMatchObject({ incomplete: 1, compared: 1, observedIncrease: 30 });
  expect(result.intervals[1].changes[0].status).toBe("incomplete");
  expect(result.intervals[2]).toMatchObject({ from: monday.observedAt, observedAt: thursday.observedAt, observedIncrease: 30 });
});

it("separates replacements, resets, new releases and removals from measured assets", () => {
  const later = sample(6, [30, 7, 250], 2);
  const added = sample(6, [10], 5).assets[0];
  later.assets.push({ ...added, releaseId: 9, published: Date.parse("2026-01-05T12:00Z") });
  later.cumulative! += 10;
  const result = summarize([sample(5, [100, 120, 4]), later]);
  expect(result.intervals[1].changes.map(c => c.status)).toEqual(["removed", "reset", "measured", "firstSeen", "newRelease"]);
  expect(result.observedIncrease).toBe(3);
  expect(summarize([sample(5, [120]), sample(6, [30])]).observedIncrease).toBeNull();
});

it("keeps a four-day cumulative increase as one observation", () => {
  const result = summarize([sample(1, [100]), sample(5, [140])]);
  expect(result.intervals.map(i => i.observedIncrease)).toEqual([null, 40]);
});
