import { expect, it } from "vitest";
import { deadline, selectMilestones } from "../../src/utils/milestones";

const today = "2026-04-04";
const item = { title: "MVP", number: 1, html_url: "", description: null, state: "open",
  open_issues: 0, closed_issues: 0, due_on: null };
const groups = [
  { repo: "a/x", unavailable: false, items: [item] },
  { repo: "b/y", unavailable: false, items: [{ ...item, open_issues: 1, closed_issues: 3, due_on: today }] },
];

it("keeps identical names and numbers separate and empty progress unknown", () => {
  const rows = selectMilestones(groups, new Set(["a/x", "b/y"]), "mvp", "", "asc", today);
  expect(rows.map(r => [r.repo, r.ratio])).toEqual([["b/y", 0.75], ["a/x", null]]);
  expect(selectMilestones(groups, new Set(["a/x"]), "", "today", "date", today)).toEqual([]);
});

it("uses UTC days and distinguishes absent dates", () => {
  expect([null, "2026-04-03T23:59:59Z", today, "2026-04-05"].map(d => deadline(d, today)))
    .toEqual(["undated", "overdue", "today", "future"]);
});
