import { expect, it, vi } from "vitest";
import { alertKey, configure, empty, milestone, observe, updateEntry, type State } from "../../src/utils/projectAlerts";
import { pinScope } from "../../src/utils/pins";

const repo = "a/b";
const base = configure(empty(), { repos: [repo], enabled: ["actions", "milestones"] });
const run = (state: State, time: number, version = "failure") => observe(state, repo, "actions",
  [{ path: "actions/runs/42", version, active: version === "failure" }], time);

it("uses UTC days and only reports crossings, including overdue", () => {
  const day = (state: State, d: number) => {
    const time = Date.UTC(2026, 11, d);
    return observe(state, repo, "milestones", [milestone(3, "2026-12-10", 7, time)], time);
  };
  const initial = day(base, 2);
  expect(initial.entries).toEqual([]);
  const soon = day(initial, 3);
  expect(soon.entries).toHaveLength(1);
  expect(day(soon, 10).entries).toEqual(soon.entries);
  expect(day(soon, 11).entries[0]).toMatchObject({ overdue: true, path: "milestone/3" });
});

it("keeps local read and dismissal independent of provider mutations and re-arms after recovery", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    const baseline = run(base, 1);
    expect(baseline.entries).toEqual([]);
    const failed = run(run(baseline, 2, "success"), 3);
    const read = updateEntry(failed, failed.entries[0], false);
    expect(run(read, 4).entries[0].read).toBe(true);
    const hidden = updateEntry(read, read.entries[0], true);
    expect(run(hidden, 5).entries).toEqual([]);
    expect(run(run(hidden, 6, "success"), 7).entries[0].path).toBe("actions/runs/42");
    expect(fetch).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

it("isolates accounts, repository selection and disabled rules", () => {
  const key = (id: string) => alertKey(pinScope({ providerKind: "github", providerConfigId: "gh", login: "a", id }));
  expect(key("1")).not.toBe(key("2"));
  expect(observe(base, "a/c", "actions", [], 1)).toBe(base);
  const off = configure(run(base, 1), { enabled: [] });
  expect(run(off, 2)).toBe(off);
  expect(run(configure(off, { enabled: ["actions"] }), 3).entries).toEqual([]);
});

it("ignores older or unavailable samples", () => {
  const state = run(base, 3, "success");
  expect(run(state, 2)).toBe(state);
  expect(observe(state, repo, "actions", null, 4)).toBe(state);
});
