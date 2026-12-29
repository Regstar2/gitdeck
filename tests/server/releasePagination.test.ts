import { afterEach, expect, it, vi } from "vitest";
import { restApiPaginate } from "../../src/server/githubClient";

vi.mock("../../src/server/authProvider", () => ({ getActiveToken: () => "fixture" }));
afterEach(() => { vi.unstubAllGlobals(); });

it.each([200, 403])("follows release pagination and rejects truncated history (%i)", async status => {
  const next = "https://api.github.com/repos/a/b/releases?page=2";
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json([{ id: 1 }], { headers: { Link: '<' + next + '>; rel="next"' } }))
    .mockResolvedValueOnce(Response.json([{ id: 2 }], { status })));
  const result = await restApiPaginate("/repos/a/b/releases?per_page=100");
  expect(result.ok).toBe(status === 200);
  if (result.ok) expect(result.data).toEqual([{ id: 1 }, { id: 2 }]);
});
