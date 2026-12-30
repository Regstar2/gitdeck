import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OfflineBoundary } from "../../src/components/Offline";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import type { AccountSummary } from "../../src/api/github";

it("replaces live operations with stale coverage, then clears the table without losing history", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  const root = createRoot(el);
  const request = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe("/api/offline");
    expect(new Headers(init.headers).get("x-gitdeck-local")).toBe("alice");
    return Response.json({ ok: true, account: "alice", status: "network", days: 7, ids: ["1"],
      cached: init.method === "POST" ? undefined : { total: 3, at: "2026-01-01T10:00:00Z",
        rows: [{ id: "1", name: "alice/private", stars: 0, forks: null }] } });
  });
  vi.stubGlobal("fetch", request);
  try {
    await act(async () => root.render(createElement(I18nProvider, null, createElement(OfflineBoundary, {
      account: { id: "alice", sessionId: null } as AccountSummary, children: "live operations",
    }))));
    expect(el.textContent).toContain("read only");
    expect(el.textContent).toContain("1/3");
    expect(el.textContent).toContain("2026-01-01T10:00:00Z");
    expect(el.textContent).not.toContain("live operations");
    expect(el.querySelector("tbody")?.textContent).toContain("alice/private0—");
    await act(async () => Array.from(el.querySelectorAll("button")).find(b => b.textContent === "Clear cache")!.click());
    expect(el.textContent).toContain("No cached statistics");
    expect(el.querySelector("summary")?.textContent).toContain("History");
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
