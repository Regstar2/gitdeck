import type { GhRepo } from "../types/github";

export const retention = [0, 1, 7, 30];
export const dayMs = 86400000;
export function usable(at: string, days: number, now = Date.now()) {
  const age = now - Date.parse(at);
  return retention.includes(days) && age >= 0 && age < days * dayMs;
}

export function summary(repos: GhRepo[], at: string) {
  const count = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
  const rows = repos.filter(r => r.id != null && r.nameWithOwner).slice(0, 500).map(r => ({
    id: String(r.id), name: r.nameWithOwner,
    stars: r.starsMissing ? null : count(r.stargazerCount),
    forks: r.forksMissing ? null : count(r.forkCount),
  }));
  return { at, total: repos.length, rows };
}

export type OfflineState = {
  status: "online" | "network" | "quota" | "denied";
  account: string;
  days: number;
  cached?: ReturnType<typeof summary>;
  ids: string[];
};
