import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ClosedIssuesView } from "../../../src/components/views/ClosedIssuesView";
import { I18nProvider } from "../../../src/i18n/I18nProvider";

it("updates the selected scope and period without showing a stale result, and distinguishes partial zero from complete zero", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  const container = document.createElement("div");
  const root = createRoot(container);
  const pending: ((response: Response) => void)[] = [];
  const request = vi.fn(() => new Promise<Response>(resolve => pending.push(resolve)));
  vi.stubGlobal("fetch", request);
  const render = (account: string, names: string[]) => act(async () => root.render(createElement(I18nProvider, null,
    createElement(ClosedIssuesView, { account, names, visible: names, refresh: 0 }))));
  const resolve = (group: unknown) => act(async () => pending.shift()!(Response.json({ ok: true, groups: [group] })));
  try {
    await render("a", ["a/x"]);
    await act(async () => container.querySelector("button")!.click());
    expect(request).toHaveBeenCalledTimes(1);
    await resolve({ repo: "a/x", status: "complete", days: { [new Date().toISOString().slice(0, 10)]: 7 } });
    expect(container.querySelector(".v")?.textContent).toBe("7");
    await render("a", ["b/y"]);
    expect(container.querySelector(".v")).toBeNull();
    await resolve({ repo: "b/y", status: "complete", days: {} });
    expect(container.querySelector(".v")?.textContent).toBe("0");
    const select = container.querySelector("select")!;
    await act(async () => {
      select.value = "7";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector(".v")).toBeNull();
    const [url, options] = request.mock.calls.at(-1) as unknown as [string, RequestInit];
    const body = JSON.parse(options.body as string);
    expect(url).toBe("/api/closed-issues");
    expect(body.repos).toEqual(["b/y"]);
    expect((Date.parse(body.end) - Date.parse(body.start)) / 86400000).toBe(6);
    await render("b", ["c/z"]);
    await resolve({ repo: "b/y", status: "complete", days: {} });
    expect(container.querySelector(".v")).toBeNull();
    await resolve({ repo: "c/z", status: "rateLimit", days: {} });
    expect(container.querySelector(".v")?.textContent).not.toBe("0");
    expect(container.textContent).toContain("GitHub rate limit reached");
    expect(container.querySelector("progress")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
