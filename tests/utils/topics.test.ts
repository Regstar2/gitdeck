import { expect, it } from "vitest";
import type { GhRepo } from "../../src/types/github";
import { filterRepos } from "../../src/utils/dashboard";
import { readTopics, topicGroups, topicView } from "../../src/utils/topics";

function repo(nameWithOwner: string, topics?: string[]) {
  return { nameWithOwner, owner: { login: nameWithOwner.split("/")[0] }, topics } as GhRepo;
}

it("distinguishes empty, missing and truncated connections and normalizes duplicates", () => {
  expect(readTopics({ totalCount: 0, nodes: [] })).toEqual([]);
  expect(readTopics(null)).toBeUndefined();
  expect(readTopics({ totalCount: 21, nodes: [] })).toBeUndefined();
  expect(readTopics({ totalCount: 1, nodes: [null] })).toBeUndefined();
  expect(readTopics({ totalCount: 2, nodes: ["App", "app"].map(name => ({ topic: { name } })) })).toEqual(["app"]);
});

it("matches any topic, preserving order and distinct identities across groups", () => {
  const a = repo("a/tool", ["app", "cli"]);
  const b = repo("b/tool", ["cli"]);
  const all = [b, a, a, repo("c/tool", []), repo("d/tool")];
  const { rows, counts } = topicView(all, new Set(["app", "cli"]));
  expect(rows).toEqual([b, a]);
  expect(Object.fromEntries(counts)).toEqual({ app: 1, cli: 2, ":empty": 1, ":unknown": 1 });
  expect(Object.fromEntries(topicGroups(rows))).toEqual({ app: [a], cli: [b, a] });
  expect(topicView(all, new Set()).rows).toHaveLength(4);
});

it("counts facets after applying other filters", () => {
  const a = repo("a/tool", ["cli"]);
  const rows = filterRepos([a, repo("b/tool", ["cli"]), repo("a/web", ["cli"]),
    { ...a, nameWithOwner: "a/tool2", isArchived: true },
    { ...a, nameWithOwner: "a/tool3", isPrivate: true },
    { ...a, nameWithOwner: "a/tool4", isFork: true }], [], {
    orgs: new Set(["a"]), languages: new Set(), search: "tool", visibility: "public",
    includeArchived: false, includeForks: false,
  });
  expect(topicView(rows, new Set(["cli"])).counts).toEqual([["cli", 1]]);
});
