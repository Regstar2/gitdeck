import { expect, it } from "vitest";
import type { GhRepo, RepoInsight } from "../../src/types/github";
import { traffic } from "../../src/utils/traffic";

const repos = ["a/x", "A/X", "b/x", "c/x"].map(nameWithOwner => ({ nameWithOwner })) as GhRepo[];
const date = "2026-12-28T15:00:00Z";

it("aligns UTC samples once per repository and preserves gaps, zero and mixed permissions", () => {
  const { rows, metrics: [views, clones] } = traffic(repos, [
    { repo: "a/x", viewsCount: 30, viewsUniques: 9, clonesError: "failed", viewDays: [
      { timestamp: "2026-12-27T01:00:00+02:00", count: 30 },
      { timestamp: "2026-12-28T00:00:00Z", count: 0 },
    ] },
    { repo: "b/x", viewsCount: 45, clonesCount: 0, cloneDays: [],
      viewDays: [{ timestamp: "2026-12-26T00:00:00Z", count: 45 }] },
    { repo: "c/x", viewsError: "denied", clonesCount: 3 },
    { repo: "z/x", viewsCount: 99 },
  ] as RepoInsight[], date);
  expect(rows[0].views.uniques).toBe(9);
  expect(views).toMatchObject({ reporting: 2, total: 75, denied: 1 });
  expect(views.daily).toHaveLength(14);
  expect(views.daily.slice(-3).map(d => d.total)).toEqual([75, null, 0]);
  expect(clones).toMatchObject({ reporting: 2, total: 3, denied: 0 });
  expect(clones.daily.every(d => d.total === null)).toBe(true);
  expect(traffic(repos, [], date).metrics[0].total).toBeNull();
});