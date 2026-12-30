import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { SavedViews } from "../../src/components/SavedViews";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { analyticsDefaults, readViews, type View } from "../../src/utils/savedViews";

it("loads after remount and edits only the chosen view", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  const root = createRoot(el);
  const apply = vi.fn();
  const current: View = {
    tab: "insights", sort: "name_asc", only: false, topics: new Set(), grouped: false,
    filters: { orgs: new Set(), languages: new Set(), search: "", includeArchived: false, includeForks: true, visibility: "all" },
    ...analyticsDefaults, selected: ["a/b"], metric: "runs", runsDays: 90,
  };
  const render = (key: number, view: View) => act(async () => root.render(createElement(I18nProvider, null,
    createElement(SavedViews, { key, storageKey: "test", current: view, apply, options: { repos: ["a/b"] } }))));
  const type = (value: string) => act(async () => {
    const input = el.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const click = (index: number) => act(async () => el.querySelectorAll("button")[index].click());
  try {
    await render(0, current);
    await type("First");
    await click(0);
    await type("Second");
    await click(0);
    await render(1, current);
    await act(async () => {
      const select = el.querySelector("select")!;
      select.value = "First";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(apply).toHaveBeenCalledWith(current);
    await render(1, { ...current, runsDays: 7 });
    await click(1);
    await type("Renamed");
    await click(2);
    expect(readViews("test",current)[0]).toEqual({ name: "Renamed", view: { ...current, runsDays: 7 } });
    await click(3);
    expect(readViews("test",current)).toEqual([{ name: "Second", view: current }]);
    expect(apply).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    localStorage.removeItem("test");
    vi.unstubAllGlobals();
  }
});
