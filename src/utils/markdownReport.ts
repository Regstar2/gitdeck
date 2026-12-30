import type { TranslationKey } from "../i18n/translations";
import type { Weekly } from "../server/weekly";
import { total, type Cell, type week } from "./weekly";

export const labels = ["activity.commits", "activity.issues", "closed.total", "activity.prs", "activity.merged",
  "repoDetails.releases", "checks.success", "checks.failed", "metric.stars", "metric.forks", "analytics.subscribers",
  "repoDetails.releaseDownloads", "repoDetails.views", "repoDetails.clones", "reaction.title",
  "ms.title", "alerts.totalAlerts", "stats.openIssues", "stats.openPrs"] as const;

type Translate = (key: TranslationKey) => string;

export function plain(value: string) {
  return value.replace(/[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/gu, " ").trim()
    .replace(/gh[pousr]_[a-zA-Z0-9_]+|github_pat_[a-zA-Z0-9_]+/g, "…")
    .replace(/[!-/:-@[-`{-~]/g, "\\$&");
}

export function repoLink(name: string, suffix = "", title = name) {
  const valid = /^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(name) && !/\/\.{1,2}$/.test(name);
  return valid && !/gh[pousr]_|github_pat_/.test(name) && /^(?:\/(?:pulls|issues|actions|releases|milestones|milestone\/\d+|actions\/runs\/\d+))?$/.test(suffix)
    ? "[" + plain(title) + "](https://github.com/" + name + suffix + ")" : plain(title);
}

type Entry = { name: string; row: Weekly | null; cells: Cell[] };

export function markdown(account: string, entries: Entry[], period: ReturnType<typeof week>,
  generated: string, analytics: boolean, detail: boolean, t: Translate) {
  if (!entries.length) throw Error("Empty scope");
  const repos = [...entries].sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const lines = ["# " + plain(account) + " · " + t(analytics ? "digest.weekly" : "overview.title"),
    "", period.from + " – " + period.to + " UTC" + (period.current ? " · " + t("sync.partial") : ""),
    "", t("report.generated") + " " + generated, "", t("stats.repositories") + " (" + repos.length + ")",
    ...repos.map(({name,row}) => "- " + repoLink(name) + " · " + (row?.observedAt ?? t("common.unavailable"))),
    "", "— " + t("common.unavailable") + " · " + t("history.none") + ". " + t("report.coverage")];
  const format = (c: Cell) => (c.value ?? "—") + (c.partial ? " (" + t("sync.partial") + ")" : "");
  function table(cells: Cell[]) {
    for (const now of [true,false]) {
      lines.push("", "### " + (now ? t("weekly.now") : period.from + " – " + period.to + " UTC"), "");
      const compare = analytics && !now && !period.current;
      lines.push("| " + t("overview.title") + " | " + t("common.total") + " |" +
        (compare ? " " + period.prior + " – " + period.before + " |" : ""), "|---|---:|" + (compare ? "---:|" : ""));
      labels.forEach((key,i) => {
        if ((i >= 15) !== now || (!analytics && i >= 8 && i < 15)) return;
        const prefix = i === 6 || i === 7 ? "CI · " : i >= 8 && i <= 10 ? "Δ " : "";
        lines.push("| " + prefix + plain(t(key)) + " | " + format(cells[i]) + " |" +
          (compare ? " " + (cells[i].prior ?? "—") + " |" : ""));
      });
    }
  }
  if (analytics) lines.push("", "Δ " + t("analytics.net") + ". " + t("repoDetails.releaseDownloads") +
    " · " + t("history.interval") + ". " + t("reaction.scope"));
  table(labels.map((_,i) => total(repos.map(r => r.cells[i]))));
  if (detail) for (const {name,row,cells} of repos) {
    lines.push("", "## " + repoLink(name), "", repoLink(name,"/issues","Issues") + " · " + repoLink(name,"/pulls","PR"));
    if (!row) { lines.push("", t("common.unavailable")); continue; }
    table(cells);
    if (analytics) for (const [index,obs] of Object.entries(row.coverage)) {
      lines.push("", t(labels[Number(index)]) + " · " + obs.covered + "/" + obs.days + " · " +
        (obs.start ?? "—") + " → " + (obs.end ?? "—"));
    }
    function list(i: number, path: string, items: string[]) {
      if (!items.length) return;
      lines.push("", repoLink(name,path,t(labels[i])) + " (" + items.length + ")" +
        (items.length > 5 || cells[i].partial ? " · " + t("sync.partial") : ""), "",
        ...items.sort().slice(0,5).map(item => "- " + item));
    }
    list(15,"/milestones",row.milestones.map(m => repoLink(name,"/milestone/"+m.number,m.title) +
      " · " + m.closed + "/" + m.total + " · " + (m.due?.slice(0,10) ?? "—") + (m.overdue ? " · "+t("ms.overdue") : "")));
    list(5,"/releases",row.releases.map(plain));
    list(7,"/actions",row.failures.map(id => repoLink(name,"/actions/runs/"+id,"CI #"+id)));
  }
  return lines.join("\n");
}