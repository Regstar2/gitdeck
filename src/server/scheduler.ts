import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "./config";
import { assertCurrent, currentSession, historyPath, sessionRevision, sessionState } from "./analyticsSession";
import { withAnalytics } from "./analyticsRoute";
import { collectDailySnapshots } from "./dashboardData";
import { budget } from "./syncBudget";
import { readJsonBody, sendJson } from "./http";
import type { AppRouter } from "./router";

type Config = { enabled: boolean; ids: string[] };
export function validConfig(value: unknown): value is Config {
  const c = value as Config;
  return typeof c?.enabled === "boolean" && Array.isArray(c.ids) && c.ids.length <= 100 &&
    (!c.enabled || c.ids.length > 0) && new Set(c.ids).size === c.ids.length &&
    c.ids.every(id => typeof id === "string" && /^[\w=:-]{1,128}$/.test(id));
}

const day = 86400000;
export class Schedule {
  attempt: number | null = null;
  collected: number | null = null;
  source: "manual" | "scheduled" | null = null;
  result: Awaited<ReturnType<typeof collectDailySnapshots>> | null = null;
  reason: string | null = null;
  controller?: AbortController;
  constructor(public config: Config) {}

  due() {
    return this.config.enabled ? (this.attempt === null ? Date.now() : this.attempt + day) : null;
  }

  start(manual: boolean, collect = collectDailySnapshots, status = () => budget().status()) {
    const due = this.due();
    if (this.controller || !this.config.ids.length || (!manual && (due === null || due > Date.now()))) return;
    const before = status();
    if (before.running || before.retryAt) return;
    const controller = this.controller = new AbortController();
    this.attempt = Date.now();
    this.source = manual ? "manual" : "scheduled";
    this.result = null;
    this.reason = null;
    return (async () => {
      try {
        const result = await collect(this.config.ids, controller.signal);
        if (controller.signal.aborted) return;
        const state = status();
        this.result = result;
        if (result.repositories.recorded) this.collected = Date.now();
        if (state.incomplete || result.metrics.failed || result.metrics.unavailable || !result.repositories.recorded)
          this.reason = state.reason || (result.repositories.recorded ? "partial" : "unavailable");
      } catch {
        this.reason = "failed";
      } finally {
        this.controller = undefined;
      }
    })();
  }
}

const path = () => historyPath(join(DATA_DIR, "sync.json"));
const jobs = sessionState(() => {
  let config: Config = { enabled: false, ids: [] };
  try {
    const saved = JSON.parse(readFileSync(path(), "utf8"));
    if (validConfig(saved)) config = saved;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return { job: new Schedule(config) };
});

let active: Schedule | undefined;
let stopped = false;
let activeRevision = -1;
function launch(manual: boolean) {
  const job = jobs.get().job;
  if (stopped) return;
  if (active !== job) active?.controller?.abort();
  active = job;
  activeRevision = sessionRevision();
  void job.start(manual);
}

export function startScheduler() {
  let revision = sessionRevision();
  let checking = false;
  let retry = 0;
  async function tick() {
    if (checking || stopped) return;
    const changed = revision !== sessionRevision();
    if (changed && activeRevision !== sessionRevision()) {
      active?.controller?.abort();
      active = undefined;
      retry = 0;
    }
    if (!changed && (retry > Date.now() || (active && (active.due() ?? Infinity) > Date.now()))) return;
    checking = true;
    revision = sessionRevision();
    try {
      await withAnalytics(async () => {
        const provider = currentSession()!.provider;
        if (provider.kind === "github" && new URL(provider.config.baseUrl).origin === "https://api.github.com") {
          launch(false);
          retry = budget().status().retryAt ?? 0;
        } else retry = Date.now() + day;
      });
    } catch {
      retry = Date.now() + 900000;
    } finally {
      checking = false;
    }
  }
  void tick();
  const timer = setInterval(tick, 60000);
  return () => {
    stopped = true;
    clearInterval(timer);
    active?.controller?.abort();
  };
}

function snapshot() {
  const job = jobs.get().job;
  const { retryAt, running, reason } = budget().status();
  const next = job.due();
  return { ok: true, ...job.config, running: running || !!job.controller, retryAt,
    next: next === null ? null : Math.max(next, retryAt ?? 0), source: job.source,
    attempt: job.attempt, collected: job.collected, result: job.result,
    reason: retryAt ? reason || "throttled" : job.reason };
}

export function registerSync(router: AppRouter) {
  router.get("/api/analytics-sync", async ({ res }) => sendJson(res, 200, snapshot()));
  router.post("/api/analytics-sync", async ({ req, res }) => {
    if (req.headers["x-gitdeck-sync"] !== "1") return sendJson(res, 403, { ok: false });
    const body = await readJsonBody(req);
    assertCurrent();
    const entry = jobs.get();
    if (validConfig(body)) {
      mkdirSync(DATA_DIR, { recursive: true });
      const config = { enabled: body.enabled, ids: body.ids };
      const target = path();
      writeFileSync(target + ".tmp", JSON.stringify(config), { mode: 0o600 });
      renameSync(target + ".tmp", target);
      entry.job.controller?.abort();
      entry.job = new Schedule(config);
      launch(false);
    } else if ((body as { manual?: boolean })?.manual === true && entry.job.config.ids.length) {
      launch(true);
    } else return sendJson(res, 400, { ok: false, error: "Invalid selection" });
    sendJson(res, 202, snapshot());
  });
}
