import { expect, it } from "vitest";
import { collect } from "../../src/server/actionRuns";

const load = (request: typeof fetch) => collect("a/b", 0, 86400000, request);

it("follows pagination with a creation filter and deduplicates", async () => {
  const urls: string[] = [];
  const row = { id: 1, workflow_id: 2, created_at: "1970-01-01T00:00:00Z", status: "queued" };
  const report = await load(async url => {
    urls.push(String(url));
    return urls.length === 1 ? Response.json({ workflow_runs: [row] },
      { headers: { link: '<next>; rel="next"' } }) :
      Response.json({ workflow_runs: [row, { ...row, id: 2 }] });
  });
  expect(urls[1]).toContain("page=2");
  expect(new URL(urls[0]).searchParams.get("created")).toBe("1970-01-01T00:00:00Z..1970-01-01T23:59:59Z");
  expect(report.runs).toHaveLength(2);
  expect(report.partial).toBe(true);
});

it.each([[403, "permission"], [429, "rateLimit"], [500, "unavailable"]] as const)(
  "does not report zero for HTTP %i", async (status, state) => {
    expect(await load(async () => new Response(null, { status }))).toMatchObject({ runs: null, state });
  });

it.each([["", "none"], ["disabled_manually", "disabled"], ["active", "empty"]])(
  "distinguishes workflow state %s", async (state, expected) => {
    const report = await load(async url => Response.json(String(url).includes("/runs?")
      ? { workflow_runs: [] } : { workflows: state ? [{ state }] : [], total_count: state ? 1 : 0 }));
    expect(report.state).toBe(expected);
    expect(report.runs).toEqual([]);
  });
