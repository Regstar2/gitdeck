import { expect, it } from "vitest";
import { counts, series } from "../../src/utils/activity";

const iso = (n: number) => new Date(n).toISOString();
it("uses independent event dates and excludes reopened issues and PRs from closures", () => {
  const closed = { state: "closed", created_at: iso(0), closed_at: iso(10) };
  const tickets = series([
    { ...closed, id: 1, pull_request: { merged_at: iso(10) } },
    { ...closed, id: 2, created_at: iso(15), pull_request: { merged_at: null } },
    { ...closed, id: 3 },
    { ...closed, id: 4, state: "open", created_at: iso(10) },
    { ...closed, id: 5, created_at: iso(20), closed_at: iso(20) }
  ], false, 10, 20);
  expect(counts([{ tickets, commits: null, branch: null, limited: false }])).toEqual([null, 1, 1, 1, 1, 1]);
});
it("deduplicates reordered SHAs per repository and sums UTC days", () => {
  const item = (sha: string, n: number) => ({ sha, commit: { committer: { date: iso(n) } } });
  const commits = series([item("b", 12), item("a", 10), item("b", 12), item("c", 20)], true, 10, 20);
  const repo = { commits, branch: "main", limited: false, tickets: {} };
  expect(counts([repo, repo], "1970-01-01")).toEqual([4, 0, 0, 0, 0, 0]);
});
