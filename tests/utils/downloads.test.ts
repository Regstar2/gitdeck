import { it, expect } from "vitest";
import { downloads, windowTotal } from "../../src/utils/downloads";
import { en } from "../../src/i18n/en";
import { ru } from "../../src/i18n/ru";

const now = Date.parse("2026-03-01T00:00:00Z");
const cutoff = now - 30 * 86400000;
const a = { id: 1, published_at: new Date(cutoff - 1).toISOString(),
  assets: [{ id: 1, download_count: 10 }, { id: 2, download_count: 5 }] };
const b = { id: 2, prerelease: true, published_at: new Date(cutoff).toISOString(),
  assets: [{ id: 3, download_count: 7 }] };

it("includes published prereleases and uses inclusive publication boundaries", () => {
  const result = downloads([a, b, { ...a, draft: true }]);
  expect(result.total).toBe(22);
  expect(windowTotal(result.releases, 30, now)).toBe(7);
  expect(windowTotal(result.releases, 30, cutoff)).toBe(22);
  expect(windowTotal(result.releases, 30, cutoff - 1)).toBe(15);
});
it("withholds incomplete totals and ignores deleted files", () => {
  expect(downloads([a, a]).total).toBeNull();
  expect(downloads([a, { ...b, assets: a.assets }]).total).toBeNull();
  expect(downloads([{ ...a, assets: [{ id: 4 }] }]).total).toBeNull();
  expect(downloads([{ ...a, assets: [{ id: 4, state: "deleted" }] }]).total).toBe(0);
});
it("labels publication windows explicitly", () => {
  expect(en["downloads.window"]).toContain("Lifetime downloads for releases published");
  expect(ru["downloads.window"]).toContain("{days}");
});
