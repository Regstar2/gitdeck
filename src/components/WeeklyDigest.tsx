import { useEffect, useRef, useState } from "react";
import { fetchWeekly } from "../api/github";
import { useI18n } from "../i18n/I18nProvider";
import type { GhRepo } from "../types/github";
import type { Weekly } from "../server/weekly";
import { cell, total, week, type Cell } from "../utils/weekly";
import { utc } from "../utils/recovery";

const labels = ["activity.commits", "activity.issues", "closed.total", "activity.prs", "activity.merged",
  "repoDetails.releases", "checks.success", "checks.failed", "metric.stars", "metric.forks", "analytics.subscribers",
  "repoDetails.releaseDownloads", "repoDetails.views", "repoDetails.clones", "reaction.title",
  "ms.title", "alerts.totalAlerts", "stats.openIssues", "stats.openPrs"] as const;

export function WeeklyDigest({ repos, account, session }: { repos: GhRepo[]; account: string; session: string }) {
  const { t } = useI18n();
  const [selected, select] = useState<string[]>([]);
  const [current, setCurrent] = useState(false);
  const [pending, setPending] = useState(false);
  const [rows, setRows] = useState<(Weekly | null)[]>([]);
  const [time, setTime] = useState(Date.now);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  const scope = repos.filter(r => selected.includes(String(r.id)));
  const period = week(time, current);
  async function generate() {
    const now = Date.now();
    setTime(now);
    setRows([]);
    setPending(true);
    const controller = new AbortController();
    task.current = controller;
    const result = [];
    for (const repo of scope) {
      const query = new URLSearchParams({ weekly: "1", repo: repo.nameWithOwner, id: String(repo.id),
        today: utc(now), current: String(current), session });
      result.push(await fetchWeekly(query, controller.signal).catch(() => null));
      if (controller.signal.aborted) return;
    }
    setRows(result);
    setPending(false);
  }
  const values = rows.map((row, i) => row ? [...row.values, cell(scope[i].openIssueCount ?? null),
    cell(scope[i].openPrCount ?? null)] : labels.map(() => cell(null)));
  function copy() {
    const lines = ["## " + account + " · " + period.from + " – " + period.to + " UTC",
      current ? t("weekly.current") : t("history.prior") + " · " + period.prior + " – " + period.before];
    for (const [j, repo] of scope.entries()) {
      lines.push("", "### " + repo.nameWithOwner);
      values[j].forEach((c, i) => {
        const prefix = i >= 15 ? t("weekly.now") + " · " : i >= 8 && i <= 10 ? "Δ " : i === 6 || i === 7 ? "CI · " : "";
        lines.push("- " + prefix + t(labels[i]) + " · " + (c.value ?? "—") +
          (c.partial ? " · " + t("sync.partial") : "") + (current ? "" : " / " + (c.prior ?? "—")));
      });
    }
    return navigator.clipboard.writeText(lines.join("\n"));
  }
  function display(c: Cell) {
    return <>{c.value ?? "—"}{c.partial && " · " + t("sync.partial")}
      {!current && <small> / {c.prior ?? "—"}</small>}</>;
  }
  return <article className="digest-card">
    <strong>{account} · {period.from} – {period.to} UTC · {current ? t("sync.partial") : t("digest.weekly")}</strong>
    <div><label><input disabled={pending} type="checkbox" checked={current} onChange={e => {
      setCurrent(e.target.checked); setRows([]);
    }} /> {t("weekly.current")}</label></div>
    <details open>
      <summary>{t("stats.repositories")} · {scope.length}/10</summary>
      <div style={{ maxHeight: 220, overflow: "auto" }}>{repos.map(r => {
        const id = String(r.id);
        const checked = selected.includes(id);
        return <div key={r.nameWithOwner}><label><input type="checkbox" checked={checked}
          disabled={pending || !r.id || (!checked && scope.length >= 10)} onChange={() => {
            select(checked ? selected.filter(v => v !== id) : [...selected, id]); setRows([]);
          }} /> {r.nameWithOwner}</label></div>;
      })}</div>
    </details>
    <button className="btn" disabled={pending || !scope.length} onClick={generate}>
      {pending ? t("common.loading") : t("common.refresh")}</button>
    {!!rows.length && <>
      <button className="digest-copy-btn" onClick={copy}>{t("digest.copyMarkdown")}</button>
      <p>{!current && t("history.prior") + " · " + period.prior + " – " + period.before + " UTC. "}
        — {t("common.unavailable")} · {t("history.none")}</p>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", whiteSpace: "nowrap" }}>
        <thead><tr><th>{t("digest.weekly")}</th><th>{t("common.total")}</th>
          {scope.map(r => <th key={r.nameWithOwner}>{r.nameWithOwner}</th>)}</tr></thead>
        <tbody>{labels.map((label, i) => <tr key={label}>
          <th style={{ textAlign: "left" }}>{i === 6 || i === 7 ? "CI · " : ""}
            {i >= 8 && i <= 10 && "Δ "}{t(label)}{i >= 15 && " · " + t("weekly.now")}</th>
          <td>{display(total(values.map(v => v[i])))}</td>
          {values.map((v, j) => <td key={j}>{display(v[i])}</td>)}
        </tr>)}</tbody>
      </table></div>
      <p>Δ {t("analytics.net")}. {t("repoDetails.releaseDownloads")} · {t("history.interval")}. {t("closed.definition")} {t("reaction.scope")}</p>
      {scope.map(({ nameWithOwner: name }, i) => {
        const base = "https://github.com/" + name;
        const row = rows[i];
        return <section key={name}>
          <strong><a href={base}>{name}</a></strong> · {t("weekly.now")} · {utc(time)} UTC
          {!row ? <p>{t("common.unavailable")}</p> : <>
            <p><a href={base + "/issues"}>{t("stats.openIssues")} {values[i][17].value ?? "—"}</a> · {" "}
              <a href={base + "/pulls"}>{t("stats.openPrs")} {values[i][18].value ?? "—"}</a></p>
            {row.milestones.map(m => <div key={m.number}>
              <a href={base + "/milestone/" + m.number}>{m.title}</a> · {m.closed}/{m.total} · {m.due?.slice(0,10) ?? "—"}
              {m.overdue && <strong> · {t("ms.overdue")}</strong>}</div>)}
            {row.failures.map(id => <div key={id}><a href={base + "/actions/runs/" + id}>CI · {t("checks.failed")} #{id}</a></div>)}
            {row.alerts?.map(path => <div key={path}><a href={base + "/" + path}>{path}</a></div>)}
            {row.releases.map(tag => <div key={tag}><a href={base + "/releases/tag/" + encodeURIComponent(tag)}>{tag}</a></div>)}
          </>}
        </section>;
      })}
    </>}
  </article>;
}
