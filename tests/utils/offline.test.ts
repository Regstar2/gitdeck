import { expect, it } from "vitest";
import { dayMs, summary, usable } from "../../src/utils/offline";
import type { GhRepo } from "../../src/types/github";

it("expires at the exact retention boundary and rejects future, disabled and invalid samples", () => {
  const at = "2026-02-01T14:30:00Z";
  const now = Date.parse(at);
  expect(usable(at, 7, now + 7 * dayMs - 1)).toBe(true);
  expect(usable(at, 7, now + 7 * dayMs)).toBe(false);
  expect(usable(at, 1, now - 1)).toBe(false);
  expect(usable(at, 0, now)).toBe(false);
  expect(usable("invalid", 30, now)).toBe(false);
});

it("bounds the projection and excludes private text and incomplete metrics", () => {
  const repos = Array.from({ length: 501 }, (_, id) => ({
    id, nameWithOwner: "a/" + id, description: "private", stargazerCount: -1, forkCount: 0,
  } as GhRepo));
  const result = summary(repos, "2026-01-01");
  expect(result.total).toBe(501);
  expect(result.rows).toHaveLength(500);
  expect(result.rows[0]).toEqual({ id: "0", name: "a/0", stars: null, forks: 0 });
});
