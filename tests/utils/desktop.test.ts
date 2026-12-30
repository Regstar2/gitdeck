import { afterEach, expect, it, vi } from "vitest";
import { alertKey, empty, observe } from "../../src/utils/projectAlerts";
import { changes, deliver, desktopKey, enable, inboxEvents, link, permission } from "../../src/utils/desktop";
import type { GhNotification } from "../../src/types/github";

const repo = "org/private";
const scope = "account";
const settings = { ...empty(), repos: [repo], enabled: ["actions", "issues", "milestones"] as const };
const prompt = vi.fn(async () => "denied");
const show = vi.fn();
class Notice {
  static permission = "granted";
  static requestPermission = prompt;
  constructor(...args: unknown[]) { show(...args); }
}
function setup() {
  vi.stubGlobal("Notification", Notice);
  vi.stubGlobal("navigator", { locks: { request: async (_: string, run: () => void) => run() } });
  localStorage.setItem(alertKey(scope), JSON.stringify(settings));
}
afterEach(() => {
  localStorage.clear();
  Notice.permission = "granted";
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("requests only on explicit enable with default permission", async () => {
  vi.stubGlobal("Notification", undefined);
  expect(await enable()).toBe("unsupported");
  setup();
  expect(await enable()).toBe("granted");
  Notice.permission = "denied";
  expect(await enable()).toBe("denied");
  Notice.permission = "default";
  expect(permission()).toBe("default");
  expect(prompt).not.toHaveBeenCalled();
  expect(await enable()).toBe("denied");
  expect(prompt).toHaveBeenCalledTimes(1);
});

it("ignores baseline, groups changes privately and claims once across tabs and restarts", async () => {
  setup();
  const start = { ...settings, enabled: [...settings.enabled] };
  const base = observe(observe(start, repo, "actions", [], 1), repo, "milestones", [], 1);
  expect(changes(start, base)).toEqual([]);
  const row = { path: "actions/runs/7", version: "failure:1", active: true };
  const next = observe(observe(base, repo, "actions", [row], 9), repo, "milestones",
    [{ ...row, path: "milestone/2", version: "soon:1" }], 9);
  const send = (account = scope, active = true, repos = [repo]) =>
    deliver(account, changes(base, next), repos, () => active, "Inbox");
  await send();
  localStorage.setItem(desktopKey(scope), "2");
  await send("other");
  await send(scope, false);
  await send(scope, true, []);
  expect(show).not.toHaveBeenCalled();
  await Promise.all([send(), send()]);
  await send();
  expect(show).toHaveBeenCalledTimes(1);
  expect(show).toHaveBeenCalledWith("Gitdeck", { body: "Inbox · 2" });
});

it("filters unread native events, preferences, backlog and opt-out", async () => {
  setup();
  const row = { unread: true, repository: { nameWithOwner: repo }, subject: { type: "Issue" },
    updatedAt: new Date(10).toISOString(), itemNumber: 8, itemHtmlUrl: "https://evil.example" } as GhNotification;
  const send = () => deliver(scope, inboxEvents([row, { ...row, unread: false, itemNumber: 9 },
    { ...row, subject: { ...row.subject, type: "PullRequest" } }]), [repo], () => true, "Inbox");
  localStorage.setItem(desktopKey(scope), "12");
  await send();
  localStorage.setItem(desktopKey(scope), "1");
  await send();
  localStorage.removeItem(desktopKey(scope));
  row.itemNumber = 10;
  await send();
  expect(show.mock.calls).toEqual([["Gitdeck", { body: "Inbox · 1" }]]);
  expect(link(repo, "issues/8")).toBe("https://github.com/org/private/issues/8");
  expect(link(repo, "../admin")).toBeUndefined();
  expect(link("evil.com@host/repo", "issues/8")).toBeUndefined();
  expect(link(repo, "releases/tag/%2e%2e")).toBeUndefined();
})