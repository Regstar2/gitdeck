import { afterEach, expect, it, vi } from "vitest";
import { checkProjects } from "../../src/api/projectAlerts";
import { configure, empty } from "../../src/utils/projectAlerts";

afterEach(() => vi.unstubAllGlobals());
const repo = "a/b";
const state = configure(empty(), { repos: [repo], enabled: ["security", "actions", "issues", "prs"] });
const signal = new AbortController().signal;

it("skips denied, partial, cached and incomplete sources", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ ok: true, data: { partial: true, runs: [] } }))
    .mockResolvedValueOnce(Response.json({ ok: true, issues: [], fetchedAt: "2000-01-01" }))
    .mockResolvedValueOnce(Response.json({ ok: true, incomplete: true, pullRequests: [], fetchedAt: new Date() }));
  vi.stubGlobal("fetch", request);
  expect(await checkProjects(state, [repo], signal)).toEqual({ state, partial: true });
});

it("does not fetch revoked repositories", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  await checkProjects(state, [], signal);
  expect(request).not.toHaveBeenCalled();
});

it("links a newly failed run only once and detects a later attempt", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  let current = configure(state, { enabled: ["actions"] });
  for (const [i, attempt] of [0, 1, 1, 2].entries()) {
    vi.spyOn(Date, "now").mockReturnValue(100 + i);
    request.mockResolvedValueOnce(Response.json({ ok: true, data: {
      partial: false, runs: attempt ? [{ id: 8, result: "failure", attempt }] : [],
    } }));
    current = (await checkProjects(current, [repo], signal)).state;
    if (i) expect(current.entries).toMatchObject([{ path: "actions/runs/8", time: i === 3 ? 103 : 101 }]);
  }
  vi.restoreAllMocks();
});
