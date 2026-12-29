import { restApiPaginate } from "../../src/server/githubClient";
import { afterEach, expect, it, vi } from "vitest";
import { Budget, budget, pageRead, providerRead, runCollection } from "../../src/server/syncBudget";
import { bindSession, invalidateSession, runSession, sessionRevision } from "../../src/server/analyticsSession";
import type { Account, Provider } from "../../src/server/providers/types";

const url = "https://api.github.com";
function scoped<T>(job: () => T) {
  const session = bindSession({ id: "local", providerKind: "github", accessToken: "test" } as Account,
    { kind: "github", config: { baseUrl: url } } as Provider, String(sessionRevision()), sessionRevision());
  return runSession(session, job);
}
afterEach(() => {
  invalidateSession();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("honors reset without sleeping or spending another request", async () => {
  vi.useFakeTimers().setSystemTime(10000);
  const mock = vi.fn().mockResolvedValueOnce(new Response("", { status: 403,
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "40" } }))
    .mockResolvedValue(new Response("ok"));
  vi.stubGlobal("fetch", mock);
  const state = new Budget();
  await state.request(url, {});
  expect(state.status().retryAt).toBe(40000);
  await expect(state.request(url, {})).rejects.toThrow("paused");
  expect(mock).toHaveBeenCalledTimes(1);
  vi.setSystemTime(40000);
  expect((await state.request(url, {})).ok).toBe(true);
});

it("bounds network and gateway retries", async () => {
  vi.useFakeTimers();
  const mock = vi.fn().mockRejectedValueOnce(new Error("secret"))
    .mockImplementation(() => Promise.resolve(new Response("", { status: 502 })));
  vi.stubGlobal("fetch", mock);
  const pending = new Budget().request(url, {});
  await vi.advanceTimersByTimeAsync(499);
  expect(mock).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect((await pending).status).toBe(502);
  expect(mock).toHaveBeenCalledTimes(3);
});

it("allows independent requests after denial", async () => {
  const mock = vi.fn().mockResolvedValueOnce(new Response("", { status: 401 }))
    .mockResolvedValueOnce(new Response("", { status: 403 })).mockResolvedValue(new Response());
  vi.stubGlobal("fetch", mock);
  const state = new Budget();
  for (const status of [401, 403, 200]) expect((await state.request(url, {})).status).toBe(status);
  expect(mock).toHaveBeenCalledTimes(3);
});

it("reserves foreground capacity, rejects duplicate jobs and cancels queued reads", () => scoped(async () => {
  const controller = new AbortController();
  const release: (() => void)[] = [];
  const mock = vi.fn(() => new Promise<Response>(resolve => release.push(() => resolve(new Response()))));
  vi.stubGlobal("fetch", mock);
  const job = async () => {
    await Promise.allSettled(Array.from({ length: 5 }, () => providerRead(url, {})));
    return { repositories: { requested: 5, recorded: 0, failed: 5 } };
  };
  const pending = runCollection(controller.signal, job);
  expect(() => runCollection(controller.signal, job)).toThrow("busy");
  const foreground = Promise.all(Array.from({ length: 4 }, () => providerRead(url, {})));
  await Promise.resolve();
  expect(mock).toHaveBeenCalledTimes(6);
  controller.abort();
  release.forEach(fn => fn());
  await foreground;
  await expect(pending).rejects.toThrow();
  expect(mock).toHaveBeenCalledTimes(6);
}));

it("marks unsafe pagination incomplete before sending credentials", () => scoped(() => {
  vi.stubGlobal("fetch", vi.fn());
  expect(() => pageRead("https://example.org/page", url, {})).toThrow();
  expect(budget().status().incomplete).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
}));

it("drops a queued request after a session change", () => scoped(async () => {
  vi.stubGlobal("fetch", vi.fn());
  const pending = providerRead(url, {});
  invalidateSession();
  await expect(pending).rejects.toThrow("Account changed");
  expect(fetch).not.toHaveBeenCalled();
}));

it("stops background requests at the rolling limit", () => scoped(async () => {
  vi.useFakeTimers().setSystemTime(1000);
  vi.stubGlobal("fetch", vi.fn(async () => new Response()));
  await runCollection(new AbortController().signal, async () => {
    for (let i = 0; i < 90; i++) await providerRead(url, {});
    await expect(providerRead(url, {})).rejects.toThrow("budget");
    return { repositories: { requested: 1, recorded: 0, failed: 1 } };
  });
  expect(budget().status().retryAt).toBe(61000);
  await providerRead(url, {});
  expect(fetch).toHaveBeenCalledTimes(91);
}));

it("rejects a repeated release page without returning partial totals", () => scoped(async () => {
  const path = "/repos/a/b/releases?per_page=100";
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[{}]", {
    headers: { link: "<" + url + path + ">; rel=\"next\"" },
  })));
  expect((await restApiPaginate(path)).ok).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(budget().status().incomplete).toBe(true);
}));
