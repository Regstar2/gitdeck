import { expect, it } from "vitest";
import { mapWithConcurrency } from "../../src/utils/mapWithConcurrency";

it("bounds bulk refresh work and keeps repository order", async () => {
  const repos = Array.from({ length: 200 }, (_, index) => index);
  let running = 0;
  let peak = 0;
  const results = await mapWithConcurrency(repos, 4, async repo => {
    peak = Math.max(peak, ++running);
    await new Promise(resolve => setImmediate(resolve));
    running--;
    return repo;
  });
  expect(peak).toBe(4);
  expect(results).toEqual(repos);
});
