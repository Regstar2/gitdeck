import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { HistoryPanel } from "../../src/components/HistoryPanel";
import { I18nProvider } from "../../src/i18n/I18nProvider";

function panel(ids: string[]) {
  return renderToStaticMarkup(createElement(I18nProvider, {
    children: createElement(HistoryPanel, { ids, revision: null, name: id => "org/" + id }),
  }));
}

it("explains first run without offering a misleading export", () => {
  expect(panel([])).toContain("Save a repository selection");
  expect(panel([])).not.toContain("CSV");
});

it("offers the saved scope and inclusive date controls", () => {
  const html = panel(["1", "2"]);
  expect(html).toContain("org/2");
  expect(html).toContain("Saved selection (2)");
  expect(html.match(/type="date"/g)).toHaveLength(2);
  for (const n of [30, 90, 365]) expect(html).toContain(">" + n + "<");
});
