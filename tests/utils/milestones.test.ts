import { expect, it } from "vitest";
import { calendarMonth, shiftMonth, deadline, selectMilestones } from "../../src/utils/milestones";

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

it("places offset timestamps and date-only values on the same UTC leap day", () => {
  const leap = "2024-02-29";
  const data = [...groups, { repo: "c/z", unavailable: true, items: [
    { ...item, due_on: "2024-03-01T00:30:00+02:00" },
    { ...item, number: 2, due_on: leap },
    { ...item, number: 3, due_on: "2024-02-29T23:30:00-02:00" },
    item,
  ] }];
  const scope = new Set(["c/z"]);
  const rows = selectMilestones(data, scope, "mvp", "", "date", leap);
  const feb = calendarMonth("2024-02", rows);
  expect(feb.offset).toBe(3);
  expect(feb.days).toHaveLength(29);
  expect(feb.days[28].events.map(r => r.status)).toEqual(["today", "today"]);
  expect(calendarMonth("2024-03", rows).days[0].events.map(r => r.status)).toEqual(["future"]);
  expect(rows.filter(r => r.status === "undated")).toHaveLength(1);
  const filtered = selectMilestones(data, scope, "", "future", "date", leap);
  expect(calendarMonth("2024-02", filtered).empty).toBe(true);
});

it("navigates year boundaries and compares UTC dates across midnight", () => {
  expect(shiftMonth("2025-12", 1)).toBe("2026-01");
  expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  expect(deadline("2026-01-01T01:00:00+02:00", "2026-01-01")).toBe("overdue");
  expect(calendarMonth("2025-02", []).days).toHaveLength(28);
});
