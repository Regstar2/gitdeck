import { expect, it } from "vitest";
import { analyticsDefaults, decode, encode, readViews, saveViews, unavailable, viewKey, type View } from "../../src/utils/savedViews";
import { filterIssues, sortIssues } from "../../src/utils/dashboard";
import { presetRange } from "../../src/utils/closedIssues";
import type { GhIssue } from "../../src/types/github";

const empty = () => new Set<string>();
const issue: View = {
  tab: "issues", sort: "created_asc", filters: {
    orgs: empty(), search: "", authors: empty(), excludedAuthors: empty(), authorMode: "include",
    assignees: empty(), boards: empty(), excludedBoards: empty(), boardMode: "include",
    repos: new Set(["o/r"]), labels: new Set(["bug"]), milestone: "o/r#3",
    dates: { cf: "2026-01-01", ct: "2026-02-01", uf: "", ut: "" }, preset: "",
  },
};
const analytics: View = {
  tab: "insights", sort: "stars_desc", only: true, topics: new Set(["java"]), grouped: true,
  filters: { orgs: empty(), languages: empty(), search: "", includeArchived: false, includeForks: true, visibility: "private" },
  ...analyticsDefaults, selected: ["o/r"], metric: "commits", activityDays: 7,
};

function memory() {
  const values = new Map<string,string>();
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string,v: string) => values.set(k,v) };
}

it("restores issue sets, exact dates and ordering through the dashboard", () => {
  const db = memory();
  saveViews("key", [{ name: "bugs", view: issue }], issue, db);
  const [{ view }] = readViews("key", issue, db);
  if (view.tab !== "issues") throw Error();
  const row = (day: string, repo = "o/r", label = "bug", number = 3) => ({
    createdAt: "2026-" + day + "T12:00:00Z", repository: { nameWithOwner: repo },
    labels: [{ name: label }], milestone: { number },
  } as GhIssue);
  const rows = [row("01-20"), row("01-10"), row("03-01"), row("01-12","o/x"),
    row("01-13","o/r","other"), row("01-14","o/r","bug",4)];
  expect(sortIssues(filterIssues(rows, view.filters, ""), view.sort)).toEqual([rows[1], rows[0]]);
});

it("keeps relative choices and selected repositories", () => {
  const view = decode(analytics, JSON.parse(encode(analytics)));
  expect(view).toEqual(analytics);
  if (view.tab !== "insights") throw Error();
  expect(presetRange(view.activityDays, new Date("2026-05-10")).start).toBe("2026-05-04");
  expect(presetRange(view.activityDays, new Date("2026-05-11")).start).toBe("2026-05-05");
  expect(unavailable(view, { repos: [], topics: [] })).toEqual(["repos: o/r","topics: java"]);
  expect(unavailable(issue, { labels: [], milestone: [] })).toEqual(["labels: bug","milestone: o/r#3"]);
});

it("isolates external identities and providers, refuses ambiguous scopes", () => {
  const db = memory();
  const key = (login: string, provider = "github") => viewKey(provider, "host", "external", login, "issues");
  saveViews(key("a"), [{ name: "private", view: issue }], issue, db);
  expect(readViews(key("b"), issue, db)).toEqual([]);
  expect(readViews(key("a","gitlab"), issue, db)).toEqual([]);
  expect(() => saveViews(key(""), [], issue, db)).toThrow();
});

it("rejects malformed, obsolete or duplicate records before overwriting storage", () => {
  const db = memory();
  for (const raw of ["{", '{"version":0,"entries":[]}']) {
    db.setItem("key",raw);
    expect(() => readViews("key",issue,db)).toThrow();
  }
  expect(() => saveViews("key", ["A","a"].map(name => ({ name, view: issue })), issue, db)).toThrow();
  for (const patch of [{ sort: "bad" }, { selected: null }, { activityDays: 5 }, { metric: "unknown" }, { filters: {} }])
    expect(() => decode(analytics, { ...JSON.parse(encode(analytics)), ...patch })).toThrow();
  expect(() => saveViews("key", [], issue, { setItem() { throw Error("quota"); } })).toThrow("quota");
});
