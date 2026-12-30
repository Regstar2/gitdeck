import { weekly } from "./weekly";
import { historyReport } from "./historyReport";
import { day, plan, type Work } from "../utils/recovery";
import { collectionSummary } from "./snapshots";
import type { Summary } from "./recovery";
import { ownerKey } from "./scheduleOwner";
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

interface Progress {
  attempt: number;
  collected: number | null;
  source: "manual" | "scheduled";
  work: Work;
  totals: Summary;
  retry: number;
  resumed: boolean;
  reason: string | null;
  nextRetry: number | null;
  started: number;
}

export class Schedule {
  controller?: AbortController;
  constructor(public config: Config, public progress?: Progress,
      private persist: (progress: Progress) => void = () => {}) {}

  get attempt() { return this.progress?.attempt ?? null; }
  get collected() { return this.progress?.collected ?? null; }
  get source() { return this.progress?.source ?? null; }
  get result() { return this.progress?.totals ?? null; }
  get reason() { return this.progress?.reason ?? null; }

  due() {
    if (!this.config.enabled || this.reason === "auth") return null;
    const p = this.progress;
    if (!p || p.attempt > Date.now()) return Date.now();
    return p.nextRetry ?? p.attempt + day;
  }

  start(manual: boolean, collect = collectDailySnapshots, status = () => budget().status()) {
    const due = this.due();
    const now = Date.now();
    if (this.controller || !this.config.ids.length || (!manual && (due === null || due > now))) return;
    const before = status();
    if (before.running || before.retryAt || ((this.attempt ?? 0) <= now && (this.progress?.nextRetry ?? 0) > now)) return;
    const previous = this.progress;
    const resume = previous && previous.work.pending.length && previous.started <= now &&
      now - previous.started < day && previous.retry < 4;
    const p: Progress = resume ? previous : {
      started: now, attempt: now, collected: this.collected, source: manual ? "manual" : "scheduled",
      work: plan(this.config.ids), totals: collectionSummary(this.config.ids.length, 0),
      retry: 0, resumed: false, reason: null, nextRetry: null,
    };
    if (!resume && previous) {
      const cutoff = now - 400 * day;
      p.work.events = previous.work.events?.filter(e => Date.parse(e.to) >= cutoff);
      p.work.gaps = previous.work.gaps.filter(g => Date.parse(g.to) >= cutoff);
      p.work.intervals = previous.work.intervals.filter(i => Date.parse(i.to) >= cutoff);
    }
    this.progress = p;
    if (resume) { p.retry++; p.resumed = true; }
    p.attempt = now;
    p.source = manual ? "manual" : "scheduled";
    p.nextRetry = now;
    p.reason = "interrupted";
    const controller = this.controller = new AbortController();
    const save = () => {
      controller.signal.throwIfAborted();
      if (p.totals.repositories.recorded && (!p.collected || p.collected < p.started)) p.collected = Date.now();
      this.persist(p);
    };
    return (async () => {
      try {
        save();
        const ids = this.config.ids.filter(id => p.work.pending.some(task => task.slice(task.indexOf(":") + 1) === id));
        const result = await collect(ids, controller.signal, { work: p.work, totals: p.totals, save });
        if (controller.signal.aborted) return;
        const state = status();
        if (result !== p.totals && result.repositories.recorded) {
          p.totals = result;
          p.work.pending = [];
        }
        p.reason = state.incomplete || p.work.pending.length || p.work.failures ||
          p.totals.metrics.failed || p.totals.metrics.unavailable || !p.totals.repositories.recorded
          ? state.reason || (p.totals.repositories.recorded ? "partial" : "unavailable") : null;
      } catch {
        p.reason = "failed";
      } finally {
        this.controller = undefined;
        if (!controller.signal.aborted) {
          try {
            const state = status();
            if (state.reason === "auth") p.reason = "auth";
            p.nextRetry = p.work.pending.length && p.retry < 4 &&
              !["auth", "denied", "permanent", "unsupported"].includes(p.reason ?? "")
              ? Math.max(Date.now() + 60000 * 2 ** p.retry, state.retryAt ?? 0) : null;
            save();
          } catch { p.reason = "failed"; }
        }
      }
    })();
  }
}

const path = () => historyPath(join(DATA_DIR, "sync.json"));
function schedule(config: Config, progress?: Progress) {
  const target = path();
  return new Schedule(config, progress, value => writeSchedule(target, config, value));
}

function writeSchedule(target: string, config: Config, progress?: Progress) {
  assertCurrent();
  const owner = ownerKey(currentSession()!.account?.id ?? "");
  writeFileSync(target + ".tmp", JSON.stringify({ ...config, owner, progress }), { mode: 0o600 });
  renameSync(target + ".tmp", target);
}

const jobs = sessionState(() => {
  try {
    const saved = JSON.parse(readFileSync(path(), "utf8"));
    const { owner, progress } = saved;
    if (progress?.reason === "interrupted" && !progress.work.pending.length) {
      progress.nextRetry = null;
      progress.reason = progress.work.failures || progress.totals.metrics.failed ||
        progress.totals.metrics.unavailable ? "partial" : null;
    }
    if (validConfig(saved) && (!owner || owner === ownerKey(currentSession()!.account?.id ?? "")))
      return { job: schedule({ enabled: saved.enabled, ids: saved.ids }, progress) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return { job: schedule({ enabled: false, ids: [] }) };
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

export function snapshot() {
  const job = jobs.get().job;
  const { retryAt: quota, running, reason } = budget().status();
  const p = job.progress;
  const retryAt = Math.max(quota ?? 0, p?.nextRetry && p.attempt <= Date.now() && p.nextRetry > Date.now() ? p.nextRetry : 0) || null;
  const next = job.due();
  return { ok: true, ...job.config, running: running || !!job.controller, retryAt,
    next: next === null ? null : Math.max(next, retryAt ?? 0), source: job.source,
    attempt: job.attempt, collected: job.collected, result: job.result,
    resumed: p?.resumed ?? false, gaps: p?.work.gaps ?? [], intervals: p?.work.intervals ?? [],
    events: p?.work.events ?? [], pending: p?.work.pending.length ?? 0,
    phase: job.controller ? "running" : quota || job.reason === "auth" ? "blocked" :
      job.reason ? "partial" : p ? "complete" : null,
    reason: quota ? reason || "throttled" : job.reason };
}

export function registerSync(router: AppRouter) {
  router.get("/api/analytics-history", ctx => {
    const { ids, events } = snapshot();
    if (ctx.url.searchParams.has("weekly")) return weekly(ctx, events);
    return historyReport(ctx, ids, events);
  });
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
      writeSchedule(target, config);
      entry.job.controller?.abort();
      entry.job = schedule(config);
      launch(false);
    } else if ((body as { manual?: boolean })?.manual === true && entry.job.config.ids.length) {
      launch(true);
    } else return sendJson(res, 400, { ok: false, error: "Invalid selection" });
    sendJson(res, 202, snapshot());
  });
}
