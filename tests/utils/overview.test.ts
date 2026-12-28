import { describe, expect, it } from "vitest";
import type { GhRepo } from "../../src/types/github";
import { filterRepos } from "../../src/utils/dashboard";
import { dataRequirementsForTab } from "../../src/utils/dataRequirements";
import { summarize } from "../../src/utils/overview";

const repo = { nameWithOwner: "org/app", owner: { login: "org" }, isPrivate: true,
  openIssueCount: 2, openPrCount: 3, pushedAt: "2026-01-01" } as GhRepo;

describe("account overview", () => {
  it("only requests repository pages initially", () => {
    expect([...dataRequirementsForTab("overview")]).toEqual(["repos"]);
  });
  it("separates counts and ignores duplicate names across pages", () => {
    const result = summarize([repo, { ...repo, nameWithOwner: "ORG/app" },
      { ...repo, nameWithOwner: "other/app", pushedAt: "2026-02-01" }]);
    expect(result.rows).toHaveLength(2);
    expect(result.issues.count).toBe(4);
    expect(result.prs.count).toBe(6);
    expect(result.lastPush).toBe(Date.parse("2026-02-01"));
  });
  it("uses the repository filter scope", () => {
    const rows = filterRepos([repo, { ...repo, nameWithOwner: "org/app2", isFork: true },
      { ...repo, nameWithOwner: "org/app3", isPrivate: false },
      { ...repo, nameWithOwner: "org/app4", isArchived: true },
      { ...repo, nameWithOwner: "org/tools" }], [], {
      search: "app", orgs: new Set(["org"]), languages: new Set(),
      visibility: "private", includeArchived: false, includeForks: false,
    });
    expect(summarize(rows).rows).toEqual([repo]);
  });
  it("distinguishes empty, zero, partial and unavailable", () => {
    const missing = { ...repo, nameWithOwner: "org/b", openIssueCount: undefined, openPrCount: 0 };
    expect(summarize([])).toMatchObject({ rows: [], lastPush: null, issues: { count: 0, partial: false } });
    expect(summarize([missing]).issues.count).toBeNull();
    expect(summarize([missing]).prs.count).toBe(0);
    expect(summarize([repo, missing]).issues).toEqual({ count: 2, partial: true });
  });
});
