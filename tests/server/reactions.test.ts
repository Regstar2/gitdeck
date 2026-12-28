import { expect, it } from "vitest";
import { collectReactions } from "../../src/server/reactions";
import { keys } from "../../src/utils/reactions";

it("bounds pages, deduplicates across pages and isolates permission and unsupported errors", async () => {
  const calls: string[] = [];
  const page = Array.from({ length: 100 }, (_, id) => ({
    id, created_at: new Date(10).toISOString(),
    reactions: { ...Object.fromEntries(keys.map(key => [key, 0])), eyes: 1, total_count: 1 },
  }));
  const result = await collectReactions("a/b", 0, 20, async path => {
    calls.push(path);
    if (path.includes("comments")) return { ok: false, error: "missing", status: path.includes("pulls") ? 404 : 403 };
    return { ok: true, data: path.includes("releases") && path.endsWith("page=2") ? [page[0]] : page };
  });
  expect(calls).toHaveLength(6);
  expect(result[0].partial).toBe(true);
  expect(result[0].counts?.[7]).toBe(100);
  expect(result[1].counts).toBeNull();
  expect(result[2]).toMatchObject({ denied: true, counts: null });
  expect(result[3]).toMatchObject({ denied: false, counts: null, partial: true });
  expect(result[4].partial).toBe(false);
  expect(result[4].counts?.[7]).toBe(100);
});
