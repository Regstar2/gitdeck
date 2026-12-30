import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { InsightsView } from "../../../src/components/views/InsightsView";
import { I18nProvider } from "../../../src/i18n/I18nProvider";
import type { GhRepo } from "../../../src/types/github";
import { buildRepoInsight } from "../../../src/utils/insights";

const repo = { nameWithOwner: "a/b" } as GhRepo;

function render(status: "ready" | "loading" | "failed") {
  const insight = buildRepoInsight({ repo, issues: [], viewsCount: 0, releasesError: "denied" });
  return renderToStaticMarkup(
    createElement(I18nProvider, {
      children: createElement(InsightsView, {
        status, insights: [insight], reposByName: new Map([["a/b", repo]]), onRepoClick: () => {},
      }),
    }),
  );
}

it("renders observed zero alongside an inaccessible source", () => {
  const html = render("ready");
  expect(html).toContain("0 views");
  expect(html).toContain("Release downloads: GitHub denied access");
  expect(html).not.toContain("0 downloads");
});

it("distinguishes loading from failure without showing stale metrics", () => {
  expect(render("loading")).toContain("Loading");
  expect(render("loading")).not.toContain("0 views");
  expect(render("failed")).toContain("GitHub request failed");
});
