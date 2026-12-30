import { createHash, randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Account, Provider } from "./providers/types";

export interface Session {
  account: Account;
  provider: Provider;
  scope: string;
  principal: string;
  publicId: string;
}

const storage = new AsyncLocalStorage<Session>();
let active: Session | undefined;
let revision = 0;

export function invalidateSession() {
  revision++;
  active = undefined;
}

export const currentSession = () => storage.getStore();
export const sessionRevision = () => revision;

export class AccountChanged extends Error {
  constructor() { super("Account changed"); }
}

export function assertCurrent() {
  const session = currentSession();
  if (session && session !== active) throw new AccountChanged();
}

export function bindSession(account: Account, provider: Provider, principal: string, version: number) {
  if (version !== revision) throw new AccountChanged();
  const url = new URL(provider.config.baseUrl);
  const scope = JSON.stringify([provider.kind, url.origin, url.pathname.replace(/\/+$/, ""), principal]);
  if (!active || active.scope !== scope || active.account.id !== account.id ||
      active.account.accessToken !== account.accessToken || active.account.providerConfigId !== account.providerConfigId) {
    if (active) invalidateSession();
    active = { account: { ...account }, provider, scope, principal, publicId: randomUUID() };
  }
  return active;
}

export function runSession<T>(session: Session, job: () => T) {
  return storage.run(session, () => {
    assertCurrent();
    return job();
  });
}

// Old jobs retain only their detached state. They cannot clear a new job's promise.
export function sessionState<T extends object>(create: () => T) {
  let entries = new WeakMap<object, T>();
  const standalone = {};
  return {
    get() {
      assertCurrent();
      const key = currentSession() ?? standalone;
      let entry = entries.get(key);
      if (!entry) entries.set(key, entry = create());
      return entry;
    },
    clear() { entries = new WeakMap(); },
  };
}

export function memoize<T extends { ok: boolean }>(ttl: number, load: (fresh: boolean) => Promise<T>) {
  const state = sessionState<{
    cached?: { value: T; expires: number };
    pending?: Promise<T>;
  }>(() => ({}));
  return {
    invalidate: state.clear,
    async get(fresh: boolean): Promise<T> {
      const entry = state.get();
      if (!fresh && entry.cached && entry.cached.expires > Date.now()) return entry.cached.value;
      if (!entry.pending) {
        entry.pending = load(fresh).then(value => {
          assertCurrent();
          if (value.ok) entry.cached = { value, expires: Date.now() + ttl };
          return value;
        }).finally(() => { entry.pending = undefined; });
      }
      return entry.pending;
    },
  };
}

export function historyPath(path: string) {
  assertCurrent();
  const session = currentSession();
  if (!session) throw new Error("Verified history scope required");
  const suffix = createHash("sha256").update(session.scope).digest("hex");
  return path.replace(/\.json$/, "." + suffix + ".json");
}
