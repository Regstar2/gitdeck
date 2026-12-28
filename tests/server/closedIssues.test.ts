import { afterEach, expect, it, vi } from "vitest";
import { closedIssues, collectClosedIssues, invalidateClosedIssues } from "../../src/server/closedIssues";
import { rangeBounds, summarizeClosedIssues } from "../../src/utils/closedIssues";
import type { RouteContext } from "../../src/server/router";

const mocks = vi.hoisted(() => ({ active: vi.fn(), send: vi.fn(), body: vi.fn() }));
vi.mock("../../src/server/accountStore", () => ({ getActive: mocks.active }));
vi.mock("../../src/server/http", () => ({ sendJson: mocks.send, parseJsonBody: mocks.body }));
const range = { start: "2026-12-01", end: "2026-12-07" };
const bounds = rangeBounds(range)!;
const signal = () => new AbortController().signal;
const issue = (id: number, closed_at = "2026-12-01T00:00:00Z") => ({ id, state: "closed", closed_at });

afterEach(() => {
  invalidateClosedIssues();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("counts distinct current issues at both boundaries, excludes PRs and reopened issues, and reads all pages beyond the Search API limit", async () => {
  const request = vi.fn(async (url: string) => {
    const query = new URL(url).searchParams;
    expect(query.get("state")).toBe("closed");
    expect(query.get("since")).toBe("2026-11-30T23:59:59Z");
    const page = Number(query.get("page"));
    if (page <= 10) return Response.json(Array.from({ length: 100 }, (_, i) => issue((page - 1) * 100 + i)));
    return Response.json([
      issue(999), issue(1000, "2026-12-07T23:59:59Z"),
      issue(1001, "2026-11-30T23:59:59Z"), issue(1002, "2026-12-08T00:00:00Z"),
      { ...issue(1003), pull_request: {} }, { ...issue(1004), state: "open", closed_at: null },
    ]);
  });
  vi.stubGlobal("fetch", request);
  const groups = await collectClosedIssues(["a/x"], "secret", bounds, signal());
  expect(groups).toEqual([{ repo: "a/x", status: "complete", days: { "2026-12-01": 1000, "2026-12-07": 1 } }]);
  expect(request).toHaveBeenCalledTimes(11);
});

it("follows a short page with a next link and discards a repository whose later page fails", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.includes("/b/y/")) return Response.json([]);
    if (url.endsWith("page=2")) return new Response(null, { status: 403 });
    return Response.json([issue(1)], { headers: { Link: '<https://api.github.com/repositories/1/issues?page=2>; rel="next"' } });
  }));
  const groups = await collectClosedIssues(["a/x", "b/y"], "secret", bounds, signal());
  expect(groups).toEqual([{ repo: "a/x", status: "permission", days: {} }, { repo: "b/y", status: "complete", days: {} }]);
  expect(summarizeClosedIssues(["a/x", "b/y"], groups, range)).toMatchObject({ total: 0, partial: true, trend: [] });
});

it.each([429, 403])("reports rate limiting (%s) and stops requesting queued repositories", async status => {
  const request = vi.fn(async () => new Response(null, { status, headers: { "Retry-After": "60" } }));
  vi.stubGlobal("fetch", request);
  const groups = await collectClosedIssues(Array.from({ length: 9 }, (_, i) => `a/r${i}`), "secret", bounds, signal());
  expect(groups.every(group => group.status === "rateLimit")).toBe(true);
  expect(request).toHaveBeenCalledTimes(4);
});

it("marks repeated or malformed pages unavailable rather than declaring a truncated count complete", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("/b/y/") ? Response.json({ error: "bad" }) :
    Response.json(Array.from({ length: 100 }, (_, i) => issue(i)))));
  const groups = await collectClosedIssues(["a/x", "b/y"], "secret", bounds, signal());
  expect(groups.map(group => group.status)).toEqual(["unavailable", "unavailable"]);
});

const account = (id: string, accessToken = "secret", providerKind = "github") => ({ id, accessToken, providerKind });
const ctx = { res: { once: vi.fn() }, req: {} } as unknown as RouteContext;
const query = (overrides = {}) => ({ account: "a", repos: ["a/x"], ...range, ...overrides });

it("caches complete results by account, repo, credential and period; refresh and different scopes are independent", async () => {
  const request = vi.fn(async () => Response.json([issue(1)]));
  vi.stubGlobal("fetch", request);
  mocks.active.mockResolvedValue(account("a"));
  mocks.body.mockResolvedValue(query());
  await closedIssues(ctx);
  await closedIssues(ctx);
  expect(request).toHaveBeenCalledTimes(1);
  mocks.body.mockResolvedValue(query({ repos: ["A/X", "b/y"] }));
  await closedIssues(ctx);
  expect(request).toHaveBeenCalledTimes(2);
  mocks.body.mockResolvedValue(query({ end: "2026-12-06" }));
  await closedIssues(ctx);
  expect(request).toHaveBeenCalledTimes(3);
  mocks.body.mockResolvedValue(query({ fresh: true }));
  await closedIssues(ctx);
  expect(request).toHaveBeenCalledTimes(4);
  mocks.active.mockResolvedValue(account("a", "new"));
  await closedIssues(ctx);
  expect(request).toHaveBeenCalledTimes(5);
  mocks.active.mockResolvedValue(account("b"));
  await closedIssues(ctx);
  expect(mocks.send.mock.lastCall?.[1]).toBe(401);
  mocks.body.mockResolvedValue(query({ account: "b" }));
  await closedIssues(ctx);
  expect(request).toHaveBeenCalledTimes(6);
  expect(JSON.stringify(mocks.send.mock.calls)).not.toContain("secret");
});

it("rejects unsupported providers and invalid ranges, and refuses an in-flight response after switching accounts", async () => {
  mocks.active.mockResolvedValue(account("a", "secret", "gitlab"));
  mocks.body.mockResolvedValue(query());
  await closedIssues(ctx);
  expect(mocks.send.mock.lastCall?.[2]).toMatchObject({ unsupported: true });
  mocks.body.mockResolvedValue(query({ start: "bad" }));
  await closedIssues(ctx);
  expect(mocks.send.mock.lastCall?.[1]).toBe(400);
  mocks.body.mockResolvedValue(query());
  mocks.active.mockResolvedValueOnce(account("a")).mockResolvedValueOnce(account("b"));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([issue(1)])));
  await closedIssues(ctx);
  expect(mocks.send.mock.lastCall?.[1]).toBe(409);
});

it("retries repositories that did not complete instead of caching a false zero", async () => {
  mocks.active.mockResolvedValue(account("a"));
  mocks.body.mockResolvedValue(query());
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 })).mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal("fetch", request);
  await closedIssues(ctx);
  await closedIssues(ctx);
  expect(request).toHaveBeenCalledTimes(2);
  expect(mocks.send.mock.lastCall?.[2]).toEqual({ ok: true, groups: [{ repo: "a/x", status: "complete", days: {} }] });
});
