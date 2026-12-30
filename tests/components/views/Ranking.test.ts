import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Ranking } from "../../../src/components/views/Ranking";
import { I18nProvider } from "../../../src/i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../../src/types/github";

it("switches metrics without remote queries and clears comparisons outside the scope", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const container = document.createElement("div");
  const root = createRoot(container);
  const rows = [{ nameWithOwner: "a/x", stargazerCount: 0 }, { nameWithOwner: "a/y", stargazerCount: 5 }] as GhRepo[];
  const render = (scope: GhRepo[]) => act(async () => root.render(createElement(I18nProvider, {
    children: createElement(Ranking, { rows: scope, generatedAt: "2026-01-01", open: vi.fn(),
      insights: [{ repo: "a/x", viewsCount: 8 }] as RepoInsight[] }),
  })));
  try {
    await render(rows);
    expect(container.querySelector("tbody button")?.textContent).toBe("a/y");
    const select = container.querySelector("select")!;
    await act(async () => {
      select.value = "views";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector("tbody button")?.textContent).toBe("a/x");
    await act(async () => container.querySelector("input")!.click());
    expect(container.querySelector("caption")).toBeTruthy();
    await render(rows.slice(1));
    expect(container.textContent).not.toContain("a/x");
    expect(container.querySelector("caption")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("downloads only checked repositories without fetching", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const createObjectURL = vi.fn((_blob: Blob) => "blob:test");
  vi.stubGlobal("URL", class extends URL { static createObjectURL = createObjectURL; static revokeObjectURL = vi.fn(); });
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    const rows = ["a/x", "a/y", "a/z"].map((nameWithOwner, stargazerCount) =>
      ({ nameWithOwner, stargazerCount })) as GhRepo[];
    await act(async () => root.render(createElement(I18nProvider, {
      children: createElement(Ranking, { rows, generatedAt: "2026-01-01", open: vi.fn(), insights: [] }),
    })));
    for (const input of Array.from(container.querySelectorAll("input")).slice(1)) {
      await act(async () => input.click());
    }
    await act(async () => container.querySelector("button")!.click());
    expect(click).toHaveBeenCalledOnce();
    const reader = new FileReader();
    const csv = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(createObjectURL.mock.calls[0][0]);
    });
    expect(csv).toContain('"a/x","stars",0,');
    expect(csv).toContain('"a/y","stars",1,');
    expect(csv).not.toContain("a/z");
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});
