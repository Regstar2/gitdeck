import { afterEach, expect, it, vi } from "vitest";
import { collect, invalidateMilestones, milestones } from "../../src/server/milestones";
import type { RouteContext } from "../../src/server/router";

const mocks = vi.hoisted(() => ({ active: vi.fn(), send: vi.fn() }));
vi.mock("../../src/server/accountStore", () => ({ getActive: mocks.active }));
vi.mock("../../src/server/http", () => ({ sendJson: mocks.send }));
vi.mock("../../src/server/dashboardData", () => ({
  getReposCached: async () => ({ ok: true, repos: [{ nameWithOwner: "a/x" }] }),
}));

afterEach(() => {
  invalidateMilestones();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("reads later pages and isolates a denied repository", async () => {
  const request = vi.fn(async (url: string) => {
    if (url.includes("/b/y/")) return new Response(null, { status: 403 });
    return Response.json(url.endsWith("page=1") ? Array.from({ length: 100 }, (_, number) => ({ number })) : [{ number: 101 }]);
  });
  vi.stubGlobal("fetch", request);
  const groups = await collect(["a/x", "b/y"], "test", new AbortController().signal);
  expect(groups[0].items).toHaveLength(101);
  expect(groups[1].unavailable).toBe(true);
  expect(request).toHaveBeenCalledTimes(3);
});

it("binds cached results to the account and credential and honours refresh", async () => {
  const request = vi.fn(async () => Response.json([]));
  vi.stubGlobal("fetch", request);
  const load = (query: string) => milestones({
    res: { once: vi.fn(), setHeader: vi.fn() }, url: new URL("http://localhost/?account=" + query),
  } as unknown as RouteContext);
  mocks.active.mockResolvedValue({ id: "a", accessToken: "secret", providerKind: "github" });
  await load("a");
  await load("a");
  expect(request).toHaveBeenCalledTimes(1);
  await load("a&fresh=1");
  expect(request).toHaveBeenCalledTimes(2);
  mocks.active.mockResolvedValue({ id: "b", accessToken: "new", providerKind: "github" });
  await load("a");
  expect(mocks.send.mock.lastCall?.[1]).toBe(401);
  await load("b");
  expect(request).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(mocks.send.mock.calls)).not.toContain("secret");
});
