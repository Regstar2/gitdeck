import { expect, it } from "vitest";
import { collect } from "../../src/server/activity";

const json = (value: unknown) => Response.json(value);
function load(...responses: Response[]) {
  return collect("a/b", 1000, 2000, async () => responses.shift()!);
}
const meta = () => json({ default_branch: "main" });
it("distinguishes empty Git repositories from missing branches", async () => {
  expect((await load(meta(), new Response("Git Repository is empty.", { status: 409 }), json([]))).commits).toEqual({});
  expect(await load(json({}), json([]))).toMatchObject({ commits: null, tickets: {} });
});
it("keeps measured sources on API failures and stops at rate limits", async () => {
  expect(await load(meta(), json([]), new Response("", { status: 500 }))).toMatchObject({ commits: {}, tickets: null });
  expect((await load(new Response("", { status: 429 }))).limited).toBe(true);
});
it("follows pagination, rejecting truncated histories", async () => {
  const page = () => json(Array(100).fill({ sha: "x", commit: { committer: { date: new Date(1000) } } }));
  expect((await load(meta(), page(), json([]), json([]))).commits).toEqual({ "1970-01-01": [1,0,0,0,0,0] });
  expect((await load(meta(), ...Array.from({ length: 10 }, page), json([]))).commits).toBeNull();
});
