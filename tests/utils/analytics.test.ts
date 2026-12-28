import { expect, it } from "vitest";
import { analytics } from "../../src/utils/analytics";
import type { GhRepo, RepoInsight } from "../../src/types/github";

const repo = (nameWithOwner: string, stargazerCount?: number) => ({ nameWithOwner, stargazerCount } as GhRepo);
const a = repo("a/project", 10);
const b = repo("b/project", 15);
const time = new Date().toISOString();

it("counts each GitHub identity once across owners and casing", () => {
  expect(analytics([a, repo("A/Project", 10), b], [], true, time, "").metrics[0])
    .toMatchObject({ value: 25, measured: 2, selected: 2, status: "complete" });
});

it("distinguishes partial totals, empty scope, unsupported sources and measured zero", () => {
  expect(analytics([a, repo("b/project")], [], true, time, "").metrics[0])
    .toMatchObject({ value: 10, measured: 1, selected: 2, status: "partial" });
  expect(analytics([], [], true, time, "").metrics[0].status).toBe("empty");
  expect(analytics([a], [], false, time, "").metrics[2]).toMatchObject({ status: "unsupported", value: null });
  expect(analytics([repo("b/project", 0)], [], true, time, "").metrics[0].value).toBe(0);
});

it("excludes unselected traffic and identifies stale results", () => {
  const data = [a, b].map(r => ({ repo: r.nameWithOwner, viewsCount: 7 } as RepoInsight));
  expect(analytics([a], data, true, time, "2020-01-01").metrics[3])
    .toMatchObject({ value: 7, stale: true, window: "14d" });
});
