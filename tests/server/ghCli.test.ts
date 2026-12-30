import { expect, it, vi } from "vitest";

const execute = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ default: { execFile: execute }, execFile: execute }));
import { readGhToken } from "../../src/server/ghCli";

it("hides one CLI process for overlapping reads and retries after failure or account change", async () => {
  execute.mockImplementationOnce((_file, _args, _options, done) => done(new Error("offline")));
  await expect(readGhToken()).rejects.toThrow("offline");
  execute.mockClear();
  for (const stdout of ["first", "second"]) {
    execute.mockImplementationOnce((_file, _args, _options, done) => done(null, { stdout }));
    const results = await Promise.all(Array.from({ length: 100 }, () => readGhToken()));
    expect(results.every(result => result.stdout === stdout)).toBe(true);
  }
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute).toHaveBeenCalledWith("gh", ["auth", "token"], { windowsHide: true, timeout: 5000 }, expect.any(Function));
});
