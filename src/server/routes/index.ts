import { registerOffline } from "./offline";
import { registerSync } from "../scheduler";
import { analyticsRoute } from "../analyticsRoute";
import { actionRuns } from "../actionRuns";
import { activity } from "../activity";
import { collectReactions } from "../reactions";
import { requireRepo } from "./shared";
import { sendJson } from "../http";
import type { AppRouter } from "../router";
import { registerAccountRoutes } from "./accounts";
import { registerAuthRoutes } from "./auth";
import { registerDashboardRoutes } from "./dashboard";
import { registerMentionRoutes } from "./mentions";
import { registerNotificationRoutes } from "./notifications";
import { registerProjectRoutes } from "./projects";
import { registerRepositoryRoutes } from "./repository";

export function registerApiRoutes(router: AppRouter): void {
  registerAuthRoutes(router);
  registerAccountRoutes(router);
  registerOffline(router);
  router.middleware = analyticsRoute;
  registerSync(router);
  registerDashboardRoutes(router);
  registerRepositoryRoutes(router);
  registerMentionRoutes(router);
  router.get("/api/action-runs", actionRuns);
  router.get("/api/activity", activity);
  router.get("/api/reactions", async ctx => {
    const repo = requireRepo(ctx);
    if (!repo) return;
    const days = Number(ctx.url.searchParams.get("days"));
    const end = Number(ctx.url.searchParams.get("end"));
    if (![7, 30, 90].includes(days) || !Number.isSafeInteger(end) || end <= 0) {
      return sendJson(ctx.res, 400, { ok: false, error: "Invalid period" });
    }
    const results = await collectReactions(repo, end - days * 86400000, end);
    sendJson(ctx.res, 200, { ok: true, results });
  });
  registerProjectRoutes(router);
  registerNotificationRoutes(router);
  router.middleware = undefined;
}
