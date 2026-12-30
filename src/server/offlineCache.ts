import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { summary, usable, type OfflineState } from "../utils/offline";
import type { GhRepo } from "../types/github";
import type { Account, Provider } from "./providers/types";
import { DATA_DIR } from "./config";
import { ownerKey } from "./scheduleOwner";

type Entry = { days: number; principal?: string; allowed?: string[]; cached?: ReturnType<typeof summary> };
const state = new Map<string, OfflineState["status"]>();
const epochs = new Map<string, number>();
const file = (id: string) => join(DATA_DIR, "offline." + ownerKey(id) + ".json");
export const generation = (id: string) => epochs.get(id) ?? 0;
export const connectivity = (id: string) => state.get(id) ?? "online";

export function eligible(a: Account, p: Provider) {
  return !a.ephemeral && !!a.login && !!a.accessToken && (a.source === "device" || a.source === "oauth" || a.source === "token")
    && a.providerKind === "github" && p.kind === "github" && new URL(p.config.baseUrl).href === "https://api.github.com/"
    && (!a.expiresAt || Date.parse(a.expiresAt) > Date.now());
}

// Authenticate the file against the existing local credential without copying it.
function tag(a: Account, payload: string) {
  return createHmac("sha256", a.accessToken).update(JSON.stringify([
    "gitdeck-offline-v1", a.id, a.providerKind, a.providerConfigId, a.login, a.obtainedAt, a.scope, payload,
  ])).digest("hex");
}

function put(a: Account, entry: Entry) {
  const payload = JSON.stringify(entry);
  mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const path = file(a.id);
  const temp = path + "." + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify({ payload, tag: tag(a, payload) }), { mode: 0o600, flag: "wx" });
    renameSync(temp, path);
  } finally { rmSync(temp, { force: true }); }
}

export function readCache(a: Account): Entry {
  try {
    const raw = JSON.parse(readFileSync(file(a.id), "utf8"));
    if (raw.tag !== tag(a, raw.payload)) return { days: 7 };
    const entry: Entry = JSON.parse(raw.payload);
    if (entry.cached && !usable(entry.cached.at, entry.days)) {
      delete entry.cached;
      put(a, entry);
    }
    return entry;
  } catch { return { days: 7 }; }
}

export function forgetOffline(id: string) {
  epochs.set(id, generation(id) + 1);
  state.delete(id);
  rmSync(file(id), { force: true });
}

export function outage(a: Account, status: "network" | "quota" | "denied") {
  if (status === "denied") {
    state.set(a.id, status);
    epochs.set(a.id, generation(a.id) + 1);
    if (!a.ephemeral && a.accessToken && a.source !== "gh-cli" && a.source !== "env") {
      const { days } = readCache(a);
      rmSync(file(a.id), { force: true });
      put(a, { days });
    }
  } else if (connectivity(a.id) !== "denied") {
    epochs.set(a.id, generation(a.id) + 1);
    state.set(a.id, status);
  }
}

export function configure(a: Account, days: number, clear: boolean) {
  const entry = readCache(a);
  epochs.set(a.id, generation(a.id) + 1);
  entry.days = days;
  if (clear || (entry.cached && !usable(entry.cached.at, days))) delete entry.cached;
  put(a, entry);
}

export function remember(a: Account, p: Provider, principal: string, repos: GhRepo[], at: string, epoch: number) {
  if (!eligible(a, p) || epoch !== generation(a.id)) return;
  const entry = readCache(a);
  if (entry.cached && entry.cached.at > at) return;
  const allowed = repos.flatMap(repo => repo.id == null ? [] : [String(repo.id)]);
  put(a, { days: entry.days, principal, allowed, cached: entry.days ? summary(repos, at) : undefined });
  state.delete(a.id);
}
