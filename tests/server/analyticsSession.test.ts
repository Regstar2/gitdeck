import { afterEach, expect, it, vi } from "vitest";
import { AccountChanged, bindSession, historyPath, invalidateSession, memoize, runSession, sessionRevision } from "../../src/server/analyticsSession";
import { snapshotKey } from "../../src/server/snapshots";
import { analyticsRoute } from "../../src/server/analyticsRoute";
import { sendJson } from "../../src/server/http";
import type { RouteContext } from "../../src/server/router";
import type { Account, Provider } from "../../src/server/providers/types";
import { invalidate, peek, swr } from "../../src/api/cache";

const mocks = vi.hoisted(() => ({ active: vi.fn(), provider: vi.fn(), draft: vi.fn() }));
vi.mock("../../src/server/accountStore", () => ({ getActive: mocks.active }));
vi.mock("../../src/server/providers/registry", () => ({ getProviderForAccount: mocks.provider }));
vi.mock("../../src/server/authProvider", () => ({ loadExternalAccountDraft: mocks.draft }));

function account(login: string) {
  return { id: "external", providerKind: "github", login, source: "gh-cli", accessToken: "private-" + login } as Account;
}

function provider(host = "api.github.com") {
  return { kind: "github", config: { baseUrl: "https://" + host },
    fetchIdentity: async () => ({ id: 12, login: "alice" }) } as unknown as Provider;
}

function session(login = "alice", host?: string) {
  return bindSession(account(login), provider(host), login, sessionRevision());
}

afterEach(() => {
  invalidateSession();
  invalidate();
  vi.restoreAllMocks();
});

it("isolates external users and hosts and preserves repository identity across renames", () => {
  const path = () => historyPath("snapshots.json");
  const a = session();
  expect(a.scope).not.toContain("private-");
  const first = runSession(a, path);
  expect(runSession(session("bob"), path)).not.toBe(first);
  expect(runSession(session("alice", "other.test"), path)).not.toBe(first);
  const rotated = bindSession({ ...account("alice"), accessToken: "rotated" }, provider(), "alice", sessionRevision());
  expect(runSession(rotated, path)).toBe(first);
  expect(rotated.publicId).not.toBe(a.publicId);
  expect(snapshotKey({ id: 7, nameWithOwner: "a/x" })).toBe(snapshotKey({ id: 7, nameWithOwner: "b/y" }));
  expect(snapshotKey({ id: 8, nameWithOwner: "a/x" })).not.toBe(snapshotKey({ id: 7, nameWithOwner: "a/x" }));
});

it("coalesces jobs, expires successful entries and retries failures", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(10);
  const load = vi.fn(async () => ({ ok: true })).mockResolvedValueOnce({ ok: false });
  const store = memoize(50, load);
  await runSession(session(), async () => {
    await Promise.all([store.get(false), store.get(false)]);
    expect(load).toHaveBeenCalledTimes(1);
    await store.get(false);
    await store.get(false);
    expect(load).toHaveBeenCalledTimes(2);
    clock.mockReturnValue(60);
    await store.get(false);
    expect(load).toHaveBeenCalledTimes(3);
  });
});

it("rejects late work across a switch and logout without evicting the new result", async () => {
  let finish!: (data: { ok: boolean; repo: string }) => void;
  const late = new Promise<{ ok: boolean; repo: string }>(resolve => { finish = resolve; });
  const load = vi.fn(async () => ({ ok: true, repo: "bob/private" })).mockReturnValueOnce(late);
  const store = memoize(10000, load);
  const old = runSession(session(), () => store.get(false));
  const b = session("bob");
  await runSession(b, () => store.get(false));
  finish({ ok: true, repo: "alice/private" });
  await expect(old).rejects.toThrow(AccountChanged);
  expect(await runSession(b, () => store.get(false))).toMatchObject({ repo: "bob/private" });
  expect(load).toHaveBeenCalledTimes(2);
  invalidateSession();
  expect(() => runSession(b, () => historyPath("snapshots.json"))).toThrow(AccountChanged);
});

function context() {
  const res = { writeHead: vi.fn(), end: vi.fn(), setHeader: vi.fn() };
  const ctx = { res, req: { headers: {} }, url: new URL("http://localhost/api/repos") } as unknown as RouteContext;
  return { ctx, res };
}

it("refuses failed verification before invoking a route", async () => {
  const { ctx, res } = context();
  mocks.active.mockResolvedValue(account("bob"));
  mocks.provider.mockResolvedValue(provider());
  const handler = vi.fn();
  await analyticsRoute(ctx, handler);
  expect(handler).not.toHaveBeenCalled();
  expect(res.writeHead.mock.calls[0][0]).toBe(401);
});

it.each(["switch", "remove", "success"])("checks identity at HTTP publication on %s", async mode => {
  const { ctx, res } = context();
  mocks.active.mockResolvedValue(account("alice"));
  mocks.provider.mockResolvedValue(provider());
  mocks.draft.mockResolvedValue({ token: "private-alice", login: "alice" });
  await analyticsRoute(ctx, () => {
    sendJson(ctx.res, 200, { repo: "private-repo" });
    if (mode === "remove") invalidateSession();
    if (mode === "switch") mocks.draft.mockResolvedValue({ token: "private-bob", login: "bob" });
  });
  expect(res.writeHead.mock.calls[0][0]).toBe(mode === "success" ? 200 : 409);
  expect(String(res.end.mock.calls[0][0]).includes("private-repo")).toBe(mode === "success");
});

it("drops a browser request after invalidation even if its signal was not aborted", async () => {
  const old = swr("repos", async () => "old");
  invalidate();
  const next = swr("repos", async () => "new");
  await expect(old.promise).rejects.toMatchObject({ name: "AbortError" });
  expect(await next.promise).toBe("new");
  expect(peek("repos")).toBe("new");
});

it("keeps a late provider page out of a second dashboard with identical repository names", async () => {
  const { getIssuesCached } = await import("../../src/server/dashboardData");
  let finish!: (items: unknown[]) => void;
  const late = new Promise<unknown[]>(resolve => { finish = resolve; });
  const listIssues = vi.fn().mockReturnValueOnce(late).mockResolvedValueOnce([{ title: "bob", repository: "org/same" }]);
  mocks.provider.mockResolvedValue({
    ...provider(),
    fetchIdentity: async (credential: string) => credential === "private-bob"
      ? { id: 2, login: "bob" } : { id: 1, login: "alice" },
    listOwners: async () => ({ ok: true, owners: ["org"] }),
    listIssues,
  });
  mocks.active.mockResolvedValue(account("alice"));
  const first = getIssuesCached(false);
  await vi.waitFor(() => expect(listIssues).toHaveBeenCalledTimes(1));
  mocks.active.mockResolvedValue(account("bob"));
  mocks.draft.mockResolvedValue({ token: "private-bob", login: "bob" });
  expect(await getIssuesCached(false)).toMatchObject({ issues: [{ title: "bob" }] });
  finish([{ title: "alice", repository: "org/same" }]);
  await expect(first).rejects.toThrow(AccountChanged);
  expect(await getIssuesCached(false)).toMatchObject({ issues: [{ title: "bob" }] });
  expect(listIssues).toHaveBeenCalledTimes(2);
});
