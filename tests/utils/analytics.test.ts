import { expect, it } from "vitest";
import { analytics, netChange } from "../../src/utils/analytics";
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

it("separates subscribers from stars and preserves coverage and zero", () => {
  const x = { ...repo("a/x", 100), subscriberCount: 4 };
  const measure = (rows: GhRepo[], github = true) => analytics(rows, [], github, time, "").metrics;
  const result = measure([x, { ...x, nameWithOwner: "A/X" }]);
  expect(result[0].value).toBe(100);
  expect(result[4]).toMatchObject({ value: 4, selected: 1, status: "complete" });
  expect(measure([x, b])[4]).toMatchObject({ value: 4, measured: 1, status: "partial" });
  expect(measure([b])[4].value).toBeNull();
  expect(measure([{ ...x, subscriberCount: 0 }])[4].value).toBe(0);
  expect(measure([x], false)[4].status).toBe("unsupported");
});

it("requires two matching observed endpoints for signed changes", () => {
  const first = { date: "2026-01-01", stars: 100, forks: 3 };
  const last = { date: "2026-01-04", stars: 95, forks: 5 };
  const x = { ...a, history: [first, last] };
  expect(netChange([x])).toEqual({ start: first.date, end: last.date, stars: -5, forks: 2 });
  expect(netChange([x, { ...b, history: x.history }])?.stars).toBe(-10);
  expect(netChange([{ ...a, history: [first] }])).toBeNull();
  expect(netChange([x, b])).toBeNull();
  expect(netChange([x, { ...b, history: [{ ...first, date: "2026-01-02" }, last] }])).toBeNull();
  expect(netChange([x, { ...b, history: [first, { ...last, date: "2026-01-03" }] }])).toBeNull();
});
