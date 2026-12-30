import { afterEach, expect, it, vi } from "vitest";
import { markdown, labels, repoLink } from "../../src/utils/markdownReport";
import { cell, week } from "../../src/utils/weekly";
import { en } from "../../src/i18n/en";
import { deliver } from "../../src/components/MarkdownActions";

const stamp = "2026-01-08T13:00:00Z";
const period = week(Date.parse(stamp), false);
function entry(name: string, count: number) {
  return { name, cells: labels.map((_,i) => cell(i === 11 ? null : i === 17 ? count : 0)),
    row: { values: [], coverage: {}, observedAt: stamp, alerts: ["private-note"], failures: [],
      releases: ["a","b","c","d","e","zzz"], milestones: [
        { title: "雪|\n[x](javascript:bad)<b>`", number: 2, due: stamp, overdue: false, closed: 1, total: 3 }
      ] } };
}
const all = [entry("org/b", 3),entry("org/a", 4),entry("other/hidden", 25)];
const build = (rows: typeof all, details = true) =>
  markdown("alice",rows,period,stamp,true,details,k => en[k]);

it("uses selected rows only and preserves missing baselines and measured zero", () => {
  const rows = all.slice(0,2);
  const output = build(rows);
  expect(output).toEqual(build(rows.reverse()));
  expect(output).toContain("alice");
  expect(output).toContain("2025-12-29 – 2026-01-04 UTC");
  expect(output).toContain("Open issues | 7 |");
  expect(output).toContain("Release downloads | — |");
  expect(output).toContain("No comparable baseline");
  expect(output).toContain("CI · Success | 0 |");
  expect(output).not.toMatch(/hidden|private-note|zzz/);
  expect(output).toContain("(6) · " + en["sync.partial"]);
  expect(build(rows,false)).not.toContain("/milestone/2");
  expect(() => build([])).toThrow();
});

it("keeps Unicode and confines links to the repository", () => {
  const output = build([all[0]]);
  expect(output).toContain("雪\\| \\[x\\]");
  expect(output).toContain("https://github.com/org/b/milestone/2");
  expect(output).not.toMatch(/<b>|\]\(javascript/);
  for (const name of ["x/..","x@y/repo","x/a\n#","x/%2e","x/雪"]) expect(repoLink(name)).not.toContain("](");
  expect(repoLink("org/a","/../evil")).not.toContain("](");
});

afterEach(() => vi.unstubAllGlobals());
it("copies locally and propagates clipboard failures", async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error("denied"));
  vi.stubGlobal("navigator",{ clipboard: { writeText } });
  await deliver("text",false);
  expect(writeText).toHaveBeenCalledWith("text");
  await expect(deliver("text",false)).rejects.toThrow("denied");
});

it("starts a local Markdown download", async () => {
  const link = { href: "", download: "", click: vi.fn() };
  vi.stubGlobal("document",{ createElement: () => link });
  await deliver("text",true);
  expect(link.href).toMatch(/^blob:/);
  expect(link.download).toMatch(/\.md$/);
  expect(link.click).toHaveBeenCalledOnce();
});