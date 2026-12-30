import { expect, it } from "vitest";
import { observe } from "../../src/server/agents";
import { summarize } from "../../src/utils/agents";

it("keeps PR and attributed commit when events fail, selecting checks by timestamp", async () => {
  const user = { login: "b[bot]", id: 4, extra: "private" };
  const at = "2026-01-01T00:00:00Z";
  const data = await observe("x/y",0,async url => {
    const path = String(url).split("/x/y/")[1].split("?")[0];
    switch (path) {
      case "issues": return Response.json([{number:1,pull_request:{}}]);
      case "pulls": return Response.json([{number:1,user,head:{sha:"abc"},created_at:at,updated_at:at,state:"open",requested_reviewers:[{}]}]);
      case "commits": return Response.json([{sha:"abc",author:user,commit:{author:{date:at}}}]);
      case "commits/abc/check-runs": return Response.json({check_runs:[
        {status:"in_progress",started_at:"2026-01-02T00:00:00Z"}, {conclusion:"failure",completed_at:at}
      ]});
      default: return new Response(null,{status:403});
    }
  });
  expect(data.partial).toBe(true);
  expect(JSON.stringify(data)).not.toContain("private");
  const report = summarize({login:"#4",name:"B",label:"",assignee:""},data.rows,0,Infinity);
  expect(report.actions.map(a => a.ref)).toEqual(["pull/1","commit/abc"]);
  expect(report.latest.state).toBe("review");
  expect(report.latest.check).toContain("in_progress");
});
it("bounds pagination and stops after throttling", async () => {
  let count = 0;
  const data = await observe("a/b",0,async () => ++count < 3 ?
    Response.json(Array(50).fill({pull_request:{}})) : new Response(null,{status:429}));
  expect(count).toBe(3);
  expect(data.limited && data.partial).toBe(true);
});