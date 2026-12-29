import { sessionRevision, assertCurrent } from "./analyticsSession";
import type { RepoMilestone } from "../types/github";
import { getActive } from "./accountStore";
import { getReposCached } from "./dashboardData";
import type { RouteContext } from "./router";
import { sendJson } from "./http";

export async function collect(names: string[], credential: string, signal: AbortSignal) {
  const queue = [...new Set(names)].map(repo => ({
    repo, items: [] as RepoMilestone[], unavailable: false,
  }));
  let index = 0;
  async function worker() {
    while (index < queue.length) {
      signal.throwIfAborted();
      const group = queue[index++];
      const seen = new Set<number>();
      try {
        for (let page = 1; ; page++) {
          signal.throwIfAborted();
          const response = await fetch(
            `https://api.github.com/repos/${group.repo}/milestones?state=open&per_page=100&page=${page}`,
            { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
              headers: { Authorization: `Bearer ${credential}`, Accept: "application/vnd.github+json" } },
          );
          if (!response.ok) throw new Error("Milestones unavailable");
          const rows: RepoMilestone[] = await response.json();
          if (!Array.isArray(rows)) throw new Error("Invalid page");
          const before = seen.size;
          for (const { number, title, html_url, state, description, due_on, open_issues, closed_issues } of rows) {
            if (seen.has(number)) continue;
            seen.add(number);
            group.items.push({ number, title, html_url, state, description, due_on, open_issues, closed_issues });
          }
          if (rows.length < 100) break;
          if (before === seen.size) throw new Error("Repeated page");
        }
      } catch {
        signal.throwIfAborted();
        group.unavailable = true;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return queue;
}

type Groups = Awaited<ReturnType<typeof collect>>;
let cache: { id: string; revision: number; expires: number; groups: Groups } | undefined;
export function invalidateMilestones() { cache = undefined; }

export async function milestones({ res, url }: RouteContext) {
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const account = await getActive();
    if (!account || account.id !== url.searchParams.get("account")) return sendJson(res, 401, { ok: false });
    if (account.providerKind !== "github") return sendJson(res, 400, { ok: false, unsupported: true });
    const { id, accessToken: credential } = account;
    const fresh = url.searchParams.get("fresh") === "1";
    if (!fresh && cache?.id === id && cache.revision === sessionRevision() && cache.expires > Date.now()) {
      return sendJson(res, 200, { ok: true, groups: cache.groups });
    }
    const result = await getReposCached(fresh);
    const current = async () => {
      const active = await getActive();
      return active?.id === id && active.accessToken === credential;
    };
    if (!result.ok || !await current()) throw new Error("Repository list unavailable");
    const groups = await collect(result.repos.map(r => r.nameWithOwner), credential, controller.signal);
    if (!await current()) throw new Error("Account changed");
    controller.signal.throwIfAborted();
    assertCurrent();
    cache = { id, revision: sessionRevision(), groups, expires: Date.now() + 300000 };
    sendJson(res, 200, { ok: true, groups });
  } catch {
    if (!controller.signal.aborted) sendJson(res, 502, { ok: false });
  }
}
