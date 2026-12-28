import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AnalyticsSummary } from "../../../src/components/views/AnalyticsSummary";
import { I18nProvider } from "../../../src/i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../../src/types/github";

it("keeps downloads and partial stars visible when traffic is denied", () => {
  const repos = [{ nameWithOwner: "a/x", stargazerCount: 10 }, { nameWithOwner: "b/x" }] as GhRepo[];
  const insights = repos.map(r => ({ repo: r.nameWithOwner, totalDownloads: 3, viewsError: "denied" } as RepoInsight));
  const html = renderToStaticMarkup(createElement(I18nProvider, {
    children: createElement(AnalyticsSummary, {
      repos, insights, github: true, loading: false, failed: false, authError: false,
      fetchedAt: "", generatedAt: "", open: () => {},
    }),
  }));
  expect(html).toContain("GitHub denied access");
  expect(html).toContain(">6<");
  expect(html).toContain("Partial data 1/2");
});
