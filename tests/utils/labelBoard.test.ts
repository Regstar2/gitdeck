import { describe, expect, it, vi } from "vitest";
import type { GhIssue } from "../../src/types/github";
import { classify, defaults, readMapping } from "../../src/utils/labelBoard";
import { filterIssues, type IssueFilters } from "../../src/utils/dashboard";
import { dataRequirementsForTab } from "../../src/utils/dataRequirements";

const defaultIssueFilters = (): IssueFilters => ({
  search: "",
  orgs: new Set(),
  repos: new Set(),
  boards: new Set(),
  excludedBoards: new Set(),
  boardMode: "include",
  labels: new Set(),
  authors: new Set(),
  excludedAuthors: new Set(),
  authorMode: "include",
  assignees: new Set(),
  dates: { cf: "", ct: "", uf: "", ut: "" },
  preset: "",
});

function issue(repo: string, ...names: string[]) {
  return {
    repository: { nameWithOwner: repo }, title: "Test", number: 1,
    labels: names.map(name => ({ name })), assignees: [{ login: "sam" }],
  } as GhIssue;
}

describe("label board", () => {
  it("uses column order across repositories without duplicating conflicts", () => {
    const a = issue("a/x", "Review", "READY");
    const b = issue("b/x", "ready");
    const c = issue("c/x", "not ready");
    const d = issue("d/x");
    expect(classify([a,b,c,d], defaults)).toEqual([[], [a,b], [], [], [c,d]]);
    expect(classify([], defaults)).toEqual([[], [], [], [], []]);
  });

  it("counts only available filtered issues without Projects data", () => {
    expect([...dataRequirementsForTab("issues")].sort()).toEqual(["issues", "repos"]);
    const filters = defaultIssueFilters();
    filters.orgs.add("a");
    filters.repos.add("a/x");
    filters.assignees.add("sam");
    filters.search = "test";
    const a = issue("a/x", "queued");
    const visible = filterIssues([a, issue("b/x")], filters, "sam");
    expect(classify(visible, ["queued", "queued"])).toEqual([[a], [], []]);
  });

  it("isolates custom settings and ignores corrupt storage", () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) =>
      key.endsWith(":a") ? JSON.stringify(["queue", "", "", ""]) : "invalid" });
    try {
      expect(readMapping("a")[0]).toBe("queue");
      expect(readMapping("b")).toEqual(defaults);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
