import { expect, it } from "vitest";
import { normalize, summarize } from "../../src/utils/actionRuns";

const base = { id: 1, workflow_id: 3, status: "completed", conclusion: "success",
  created_at: "2026-01-01T00:00:00Z" };
const from = Date.parse(base.created_at);
const until = from + 86400000;

it("uses only successes and failures for the denominator", () => {
  const rows = Array.from({ length: 10 }, (_, id) => ({
    ...base, id, conclusion: id < 8 ? "success" : "failure"
  }));
  const { runs } = normalize([...rows, { ...base, id: 10, status: "in_progress" }], from, until);
  expect(summarize(runs)).toMatchObject({ denominator: 10, rate: 80, counts: { running: 1 } });
});

it("keeps the newest attempt even across repeated pages", () => {
  const { runs } = normalize([{ ...base, run_attempt: 2, conclusion: "cancelled" }, base, base,
    { ...base, id: 2, conclusion: "skipped" }, { ...base, id: 3, status: "queued" }], from, until);
  expect(summarize(runs)).toEqual({ denominator: 0, rate: null,
    counts: { success: 0, failure: 0, other: 1, cancelled: 1, queued: 1, running: 0 } });
});

it("uses half-open UTC dates and flags missing timestamps", () => {
  const data = normalize([base, { ...base, id: 2, created_at: undefined },
    { ...base, id: 3, created_at: new Date(until).toISOString() },
    { ...base, id: 4, created_at: new Date(from - 1).toISOString() }], from, until);
  expect(data.partial).toBe(true);
  expect(data.runs.map(r => r.id)).toEqual([1]);
});
