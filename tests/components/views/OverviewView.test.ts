import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OverviewView } from "../../../src/components/views/OverviewView";
import { I18nProvider } from "../../../src/i18n/I18nProvider";
import { summarize } from "../../../src/utils/overview";
import type { GhRepo } from "../../../src/types/github";

it("opens scoped work and keeps milestones when CI fails", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const repo = { nameWithOwner: "a/b", openIssueCount: 7, openPrCount: 2 } as GhRepo;
  const open = vi.fn();
  const request = vi.fn(async (url: string) => {
    if (url.includes("ci-health")) throw new Error("offline");
    return Response.json({ groups: [{ repo: "a/b", items: [{}] }] });
  });
  vi.stubGlobal("fetch", request);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(I18nProvider, {
      children: createElement(OverviewView, {
        account: "a", summary: summarize([repo]), visible: [repo], refresh: 0, open, children: null,
      }),
    })));
    expect(request).not.toHaveBeenCalled();
    container.querySelectorAll("tbody button").forEach(button => (button as HTMLButtonElement).click());
    expect(open.mock.calls).toEqual([[repo, "overview"], [repo, "issues"], [repo, "prs"]]);
    await act(async () => container.querySelector("button")!.click());
    expect(request).toHaveBeenCalledTimes(2);
    expect(container.querySelector("tbody td:last-child")?.textContent).toBe("1");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
