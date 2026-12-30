import type { GhNotification } from "../types/github";
import { alertKey, type Rule, type State } from "./projectAlerts";

export const desktopKey = (scope: string) => "gitdeck.desktop." + scope;
export function permission(): NotificationPermission | "unsupported" {
  return typeof Notification === "function" && typeof Notification.requestPermission === "function" && navigator.locks
    ? Notification.permission : "unsupported";
}

export async function enable(): Promise<ReturnType<typeof permission>> {
  try {
    return permission() === "default" ? await Notification.requestPermission() : permission();
  } catch { return "unsupported"; }
}

export function link(repo: string, path: string) {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /^\.+$/.test(repo.split("/")[1])) return;
  if (!/^(?:(?:issues|pull|actions\/runs|milestone|security\/[\w-]+)\/\d+|releases\/tag\/(?!\.+$)(?:[\w.!~*'()-]|%[\da-fA-F]{2})+)$/.test(path)) return;
  const url = new URL("https://github.com/" + repo + "/" + path);
  if (url.pathname === "/" + repo + "/" + path) return url.href;
}

type Event = { repo: string; rule: Rule; path: string; version: string; time: number };

export function inboxEvents(rows: GhNotification[]): Event[] {
  return rows.flatMap(n => {
    const issue = n.subject.type === "Issue";
    if (!n.unread || (!issue && n.subject.type !== "PullRequest") || !Number.isSafeInteger(n.itemNumber) || !n.itemNumber) return [];
    return [{
      repo: n.repository.nameWithOwner, rule: issue ? "issues" : "prs",
      path: (issue ? "issues/" : "pull/") + n.itemNumber,
      version: n.updatedAt, time: Date.parse(n.updatedAt),
    } as Event];
  });
}

export function changes(before: State, after: State): Event[] {
  return after.entries.flatMap(e => {
    const version = after.previous[JSON.stringify([e.repo, e.rule])]?.versions[e.path];
    return version && !before.entries.includes(e) && !e.read ? [{ ...e, version }] : [];
  });
}

// Persist claims before showing anything. Fail closed if storage or locking fails.
export async function deliver(scope: string, events: Event[], accessible: string[], current: () => boolean, label: string) {
  if (!scope || !events.length || permission() !== "granted") return;
  const key = desktopKey(scope);
  try {
    await navigator.locks.request(key, () => {
      const since = Number(localStorage.getItem(key));
      const settings: State = JSON.parse(localStorage.getItem(alertKey(scope)) || "null");
      if (!since || !settings || !current() || permission() !== "granted") return;
      const history = key + ".seen";
      const seen = new Set<string>(JSON.parse(localStorage.getItem(history) || "[]"));
      const urls: string[] = [];
      for (const e of events) {
        const url = link(e.repo, e.path);
        if (!url || !(e.time > since) || !accessible.includes(e.repo) ||
            !settings.repos.includes(e.repo) || !settings.enabled.includes(e.rule)) continue;
        const id = JSON.stringify([url, e.version]);
        if (seen.has(id)) continue;
        seen.add(id);
        urls.push(url);
      }
      if (!urls.length) return;
      localStorage.setItem(history, JSON.stringify([...seen]));
      const notice = new Notification("Gitdeck", { body: label + " · " + urls.length });
      notice.onclick = () => {
        notice.close();
        if (!current() || Number(localStorage.getItem(key)) !== since) return;
        if (urls.length === 1) window.open(urls[0], "_blank", "noopener,noreferrer");
        else window.focus();
      };
    });
  } catch { /* The in-app inbox remains available. */ }
}