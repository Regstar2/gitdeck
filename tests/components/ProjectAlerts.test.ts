import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ProjectAlerts } from "../../src/components/ProjectAlerts";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { alertKey, empty } from "../../src/utils/projectAlerts";
import type { GhRepo } from "../../src/types/github";

it("renders only accessible local links, marks read and dismisses without provider calls", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const repo = "org/app";
  const key = alertKey("first");
  const path = "actions/runs/9";
  localStorage.setItem(key, JSON.stringify({
    ...empty(), repos: [repo], enabled: ["actions"],
    entries: [{ repo, rule: "actions", path, time: 100, read: false, overdue: false }],
  }));
  const render = async (scope: string, names: string[]) => {
    await act(async () => root.render(createElement(I18nProvider, {
      children: createElement(ProjectAlerts, { scope, key: scope,
        repos: names.map(nameWithOwner => ({ nameWithOwner } as GhRepo)) }),
    })));
  };
  try {
    await render("first", [repo]);
    expect(host.querySelector("a")?.href).toBe("https://github.com/org/app/" + path);
    await act(async () => host.querySelector<HTMLButtonElement>("p button")!.click());
    expect(JSON.parse(localStorage.getItem(key)!).entries[0].read).toBe(true);
    await render("second", [repo]);
    expect(host.querySelector("a")).toBeNull();
    await render("first", []);
    expect(host.querySelector("a")).toBeNull();
    await render("first", [repo]);
    await act(async () => host.querySelector<HTMLButtonElement>("p button")!.click());
    expect(host.querySelector("a")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    localStorage.removeItem(key);
    vi.unstubAllGlobals();
  }
});
