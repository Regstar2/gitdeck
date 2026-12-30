import { expect, it } from "vitest";
import { agentKey, summarize, type Observation } from "../../src/utils/agents";

const agent = { login: "Build[bot]", name: "Build", assignee: "alex", label: "agent" };
const pr: Observation = { kind: "pr", ref: "pull/1", state: "review", actor: { login: "build[bot]", id: 8 }, at: "2026-03-01T00:00:00Z" };
const start = Date.parse(pr.at);
const end = start + 86400000;

it("separates associations from evidence and deduplicates actions", () => {
  const human = { ...pr, kind: "issue" as const, ref: "issues/2", state: "open", actor: { login: "alex" }, labels: ["Agent"], owners: ["alex"] };
  const report = summarize(agent,[human,pr,pr],start,end);
  expect(report.actions).toEqual([pr]);
  expect(report.tasks).toEqual([human,pr]);
  expect(report.latest).toBe(pr);
});
it("handles renames only with explicit stable ID and never guesses missing actors", () => {
  const rows = [{ ...pr, actor: null }, { ...pr, ref: "pull/2", actor: { id: 8, login: "other" } }];
  expect(summarize(agent,rows,start,end).actions).toHaveLength(0);
  expect(summarize({...agent,login:"#8"},rows,start,end).actions).toEqual([rows[1]]);
});
it("uses half-open dates, keeping older open work separate", () => {
  const report = summarize(agent,[pr,{...pr,ref:"pull/2",at:new Date(end).toISOString()}],start+1,end);
  expect(report.actions).toEqual([]);
  expect(report.tasks).toHaveLength(2);
});
it("isolates hosts and accounts", () => {
  expect(new Set([agentKey("a","1"), agentKey("b","1"), agentKey("a","2")]).size).toBe(3);
});