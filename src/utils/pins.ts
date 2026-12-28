import type { AccountSummary } from "../api/github";
import type { GhRepo } from "../types/github";

type Repo = Pick<GhRepo, "id" | "nameWithOwner">;
type Account = Pick<AccountSummary, "providerKind" | "providerConfigId" | "id" | "login">;

export function pinScope(account: Account) {
  return "gitdeck.pins.v1." + JSON.stringify([
    account.providerKind, account.providerConfigId, account.id, account.login,
  ]);
}

export function pinKey(repo: Repo) {
  return repo.id == null ? "name:" + repo.nameWithOwner.toLowerCase() : "id:" + repo.id;
}

export function savePins(scope: string, pins: Set<string>) {
  try {
    localStorage.setItem(scope, JSON.stringify([...pins]));
    return true;
  } catch {
    return false;
  }
}

export function readPins(scope: string) {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(scope) ?? "[]");
    if (Array.isArray(data)) {
      return new Set(data.filter((key): key is string =>
        typeof key === "string" && /^(id:.+|name:.+\/.+)$/.test(key)));
    }
  } catch {
    // Invalid or unavailable local storage starts with an empty selection.
  }
  return new Set<string>();
}

export function groupPins<T extends Repo>(rows: T[], pins: Set<string>, only: boolean) {
  const pinned: T[] = [];
  const rest: T[] = [];
  for (const repo of rows) {
    if (pins.has(pinKey(repo))) pinned.push(repo);
    else if (!only) rest.push(repo);
  }
  return pinned.concat(rest);
}
