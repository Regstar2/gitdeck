import { describe, expect, it } from "vitest";
import { calculate, initial, parseSettings } from "../../src/utils/scoring";
import { localInsight } from "../../src/utils/localInsight";
import type { RepoInsight, RepoCIHealth } from "../../src/types/github";

const repo = { issueCount: 2, staleIssueCount: 1, plannedCount: 1, stalePlannedCount: 1,
  daysSincePush: 10, securityAlertsCount: 0, alerts: ["3 stale issues need attention."],
  opportunities: [], correlations: [] } as unknown as RepoInsight;
describe("Score preferences", () => {
  it("excludes planned work from both deductions", () => {
    expect(calculate(repo, initial).healthScore).toBe(75);
    expect(calculate(repo, {...initial, ignorePlans:false}).healthScore).toBe(64);
  });
  it("validates stored preferences and retains zero", () => {
    expect(parseSettings("{")).toEqual(initial);
    expect(parseSettings(JSON.stringify({ weights:{ base:101, stale:-1, open:0 }})).weights)
      .toEqual({...initial.weights, open:0});
  });
  it("treats missing CI as neutral and ignores undecided runs", () => {
    const s = {...initial, weights:{...initial.weights, ci:20}};
    expect(calculate(repo,s).points.ci).toBe(0);
    expect(calculate(repo,s,{ successCount:1, failureCount:3 } as RepoCIHealth).points.ci).toBe(-10);
  });
  it("caps both ends and preserves the raw total", () => {
    expect(calculate({...repo, daysSincePush:1},{...initial,weights:{...initial.weights,base:100}}))
      .toMatchObject({healthScore:100,raw:107,healthLabel:"strong"});
    expect(calculate(repo,{...initial,weights:{...initial.weights,base:0}}))
      .toMatchObject({healthScore:0,raw:-3,healthLabel:"risky"});
  });
  it("translates Russian notes without rewriting source data", () => {
    expect(localInsight(repo,"ru").alerts[0]).toContain("30 дней");
    expect(localInsight(repo,"en").alerts[0]).toContain("stale");
  });
});
