import { eligible, outage } from "./offlineCache";
import { AsyncLocalStorage } from "node:async_hooks";
import { backoff, quota } from "../utils/quota";
import { assertCurrent, currentSession } from "./analyticsSession";

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(new Error("Request cancelled"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}

const background = new AsyncLocalStorage<AbortSignal>();
export const inSync = () => !!background.getStore();
export function checkScope() {
  assertCurrent();
  background.getStore()?.throwIfAborted();
}

export class Budget {
  private active = 0;
  private workers = 0;
  private queue: { low: boolean; start: () => void }[] = [];
  private used: number[] = [];
  private resume = 0;
  private until = 0;
  reason: string | null = null;
  incomplete = false;
  coverage?: { requested: number; recorded: number; failed: number };
  running = false;

  status() {
    return { running: this.running, incomplete: this.incomplete, reason: this.reason,
      retryAt: Math.max(this.resume, this.until) > Date.now() ? Math.max(this.resume, this.until) : null, coverage: this.coverage };
  }

  private drain() {
    while (this.active < 6) {
      let index = this.queue.findIndex(item => !item.low);
      if (index < 0 && this.workers < 2 && this.queue.length) index = 0;
      if (index < 0) return;
      const [item] = this.queue.splice(index, 1);
      this.active++;
      if (item.low) this.workers++;
      item.start();
    }
  }

  async request(url: string, init: RequestInit, graphql = false) {
    const signal = background.getStore() ?? init.signal ?? undefined;
    const low = inSync();
    for (let attempt = 0; ; attempt++) {
      checkScope();
      if (this.queue.length >= 256) throw new Error("Request queue full");
      await new Promise<void>(start => {
        this.queue.push({ low, start });
        this.drain();
      });
      try {
        checkScope();
        signal?.throwIfAborted();
        const now = Date.now();
        this.used = this.used.filter(time => time > now - 60000);
        if (this.until > now) {
          noteFailure("quota");
          throw new Error("Quota paused");
        }
        if (this.used.length >= (low ? 90 : 600)) {
          this.reason = "budget";
          noteFailure("quota");
          this.resume = this.used[this.used.length - 90] + 60000;
          if (!low) this.until = this.used[0] + 60000;
          throw new Error("Request budget reached");
        }
        this.used.push(now);
        if (this.used.length >= 90) this.resume = this.used[this.used.length - 90] + 60000;
        const timeout = AbortSignal.timeout(15000);
        let response: Response | undefined;
        let detail = "";
        try {
          response = await fetch(url, { ...init, redirect: "error",
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
          if ((graphql && response.ok) || response.status === 403) {
            const body = await response.clone().text();
            if (response.status === 403) detail = body;
            else if (response.ok) {
              const errors = JSON.parse(body)?.errors;
              if (errors?.length) detail = JSON.stringify(errors);
            }
          }
        } catch {
          checkScope();
          signal?.throwIfAborted();
          this.reason = "transient";
          if (attempt >= 2) {
            noteFailure("network");
            throw new Error("Provider unavailable");
          }
          response = undefined;
        }
        checkScope();
        if (response) {
          const { reason, until } = quota(response, detail);
          if (reason === "auth" || reason === "denied") noteFailure("denied");
          else if (reason === "throttled") noteFailure("quota");
          else if (reason === "transient" && (until || attempt >= 2)) noteFailure("network");
          this.until = Math.max(this.until, until);
          if (reason || until) this.reason = reason ?? "throttled";
          if (low && reason && reason !== "unsupported" && reason !== "transient") {
            this.incomplete = true;
          }
          if (reason !== "transient" || until || attempt >= 2) return response;
          await response.body?.cancel();
        }
      } finally {
        this.active--;
        if (low) this.workers--;
        this.drain();
      }
      await wait(backoff(attempt), signal);
    }
  }
}

const readState = new AsyncLocalStorage<{ incomplete: boolean }>();

export async function trackedRead<T>(load: () => Promise<T>) {
  const state = { incomplete: false };
  const value = await readState.run(state, load);
  return { value, incomplete: state.incomplete };
}

function noteFailure(reason: "denied" | "network" | "quota") {
  const read = readState.getStore();
  if (read) read.incomplete = true;
  const session = currentSession();
  if (session?.account && session.provider && eligible(session.account, session.provider)) outage(session.account, reason);
}

const scopes = new Map<string, Budget>();
export function budget() {
  checkScope();
  const session = currentSession();
  if (!session) throw new Error("Verified session required");
  let value = scopes.get(session.scope);
  if (!value) scopes.set(session.scope, value = new Budget());
  return value;
}

export function partial() {
  const read = readState.getStore();
  if (read) read.incomplete = true;
  if (currentSession()) budget().incomplete = true;
}

export function providerRead(url: string, init: RequestInit, graphql = false) {
  if (!currentSession() || (init.method && init.method !== "GET" && !graphql)) return fetch(url, init);
  return budget().request(url, init, graphql);
}

export function pageRead(url: string, root: string, init: RequestInit) {
  const target = new URL(url);
  if (target.origin !== new URL(root).origin || target.username || target.password) {
    partial();
    throw new Error("Invalid pagination origin");
  }
  return providerRead(url, { ...init, redirect: "error" });
}

export function runCollection<T extends { repositories: NonNullable<Budget["coverage"]> }>(
  signal: AbortSignal, job: () => Promise<T>,
) {
  const state = budget();
  if (state.running || state.status().retryAt) throw new Error("Collection busy or paused");
  state.running = true;
  state.incomplete = false;
  state.reason = null;
  state.coverage = undefined;
  return background.run(signal, async () => {
    try {
      checkScope();
      const result = await job();
      checkScope();
      state.coverage = { ...result.repositories };
      if (result.repositories.failed) state.incomplete = true;
      return result;
    } catch (error) {
      state.incomplete = true;
      throw error;
    } finally {
      state.running = false;
    }
  });
}
