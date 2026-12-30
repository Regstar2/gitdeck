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

it("renders cumulative publication cohorts and links to individual releases", () => {
  const html = renderToStaticMarkup(createElement(I18nProvider, {
    children: createElement(AnalyticsSummary, {
      repos: [{ nameWithOwner: "a/x" }] as GhRepo[],
      insights: [{ repo: "a/x", totalDownloads: 22, releaseRows: [{
        id: 1, tag: "v/1", prerelease: true, published: Date.now() - 1000, total: 22,
        assets: [{ id: 1, name: "app.zip", count: 22 }],
      }] }] as RepoInsight[],
      github: true, loading: false, failed: false, authError: false,
      fetchedAt: "", generatedAt: "", open: () => {},
    }),
  }));
  expect(html).toContain("Lifetime downloads for releases published in the last 30 days");
  expect(html).toContain("https://github.com/a/x/releases/tag/v%2F1");
  expect(html).toContain("app.zip · 22");
  expect(html).toContain("Prerelease");
});

it("renders daily coverage and repository traffic links", () => {
  const html = renderToStaticMarkup(createElement(I18nProvider, {
    children: createElement(AnalyticsSummary, {
      repos: [{ nameWithOwner: "a/x" }] as GhRepo[],
      insights: [{ repo: "a/x", viewsCount: 30, clonesCount: 0 }] as RepoInsight[],
      github: true, loading: false, failed: false, authError: false,
      fetchedAt: "", generatedAt: "2026-12-28T00:00:00Z", open: () => {},
    }),
  }));
  expect(html).toContain("https://github.com/a/x/graphs/traffic");
  expect(html).toContain("2026-12-15");
  expect(html).toContain("Clones (last 14 days) 0");
});
