import { useChoice } from "../SavedViews";
import { rankingCsv } from "../../utils/rankingCsv";
import { useState } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../types/github";
import { presetRange } from "../../utils/closedIssues";
import { difference, measured, rank } from "../../utils/ranking";
import { releaseActivity } from "../../utils/releaseActivity";
import { traffic } from "../../utils/traffic";
import { labels, useRanking, type Metric } from "./useRanking";

type Props = { rows: GhRepo[]; insights: RepoInsight[]; generatedAt: string; fetchedAt?: string; authError?: boolean; failed?: boolean; open: (repo: GhRepo) => void };

export function Ranking(props: Props) {
  const { t } = useI18n();
  const [metric, setMetric] = useChoice("metric", "stars");
  const scope = JSON.stringify(props.rows.map(r => r.nameWithOwner));
  return <section className="insight-card">
    <h3>{t("ranking.title")}</h3>
    <label>{t("ranking.metric")} <select value={metric} onChange={e => setMetric(e.target.value as Metric)}>
      {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
    </select></label>
    <Results key={metric + scope} {...props} metric={metric} scope={scope} />
  </section>;
}

function Results({ rows, insights, generatedAt, fetchedAt, authError, failed, open, metric, scope }: Props & { metric: Metric; scope: string }) {
  const { t, language } = useI18n();
  const [ascending, setAscending] = useChoice("ascending", false);
  const [selected, setSelected] = useChoice("selected", []);
  const { now, remote, lazy, limited, loading } = useRanking(metric, scope);
  const snapshot = metric === "stars" || metric === "forks";
  const daily = metric === "views" || metric === "clones" ? traffic(rows, insights, generatedAt) : null;
  const releases = metric === "releases" ? releaseActivity(rows.map(r => r.nameWithOwner), insights, 30, "all", now) : null;
  const sources = new Map(insights.map(i => [i.repo.toLowerCase(), i]));
  const dates = daily?.metrics[0].daily.map(d => d.date) ?? [];
  const range = presetRange(30, new Date(now));
  const period = metric === "downloads" ? t("analytics.lifetime") :
    metric === "reactions" ? new Date(now - 30 * 86400000).toISOString() + " – " + new Date(now).toISOString() :
    lazy || releases ? range.start + " – " + range.end + " UTC" :
    dates.length ? dates[0] + " – " + dates[dates.length - 1] + " UTC" : "";
  const ranked = rank(rows.map((repo, i) => {
    const name = repo.nameWithOwner;
    const source = sources.get(name.toLowerCase());
    const release = releases?.rows[i];
    const series = metric === "views" || metric === "clones" ? daily?.rows[i][metric] : undefined;
    const value = measured(lazy ? remote[name]?.value : snapshot ?
      (metric === "stars" ? repo.stargazerCount : repo.forkCount) :
      metric === "subscribers" ? repo.subscriberCount : metric === "downloads" ? source?.totalDownloads :
      release ? release.stats?.count : series?.count);
    const partial = lazy ? remote[name]?.partial : metric === "downloads" ?
      source?.releaseHistoryComplete === false : release?.partial;
    const points = new Map<string, number>();
    if (snapshot) {
      for (const item of repo.history ?? []) {
        if (item.date && measured(item[metric]) !== null) points.set(item.date, item[metric]);
      }
    } else if (series) {
      for (const date of dates) {
        const count = series.days.get(date);
        if (count !== undefined) points.set(date, count);
      }
    }
    return { name, repo, value, partial, points };
  }), ascending);
  const chosen = ranked.filter(r => selected.includes(r.name));
  const timeline = daily ? dates : [...new Set(chosen.flatMap(r => [...r.points.keys()]))].sort();
  const peak = Math.max(1, ...chosen.flatMap(r => timeline.length ? [...r.points.values()] : [r.value ?? 0]));
  const signed = new Intl.NumberFormat(language, { signDisplay: "exceptZero" });
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" });
  function change(points: Map<string, number>) {
    const days = [...points.keys()].sort();
    if (days.length < 2) return;
    const start = days[0], end = days[days.length - 1];
    const sample = (date: string) => ({ unit: metric, window: "snapshot", value: points.get(date) ?? null });
    const diff = difference(sample(start), sample(end));
    return diff ? { ...diff, start, end } : undefined;
  }
  function trend(points: Map<string, number>) {
    const diff = change(points);
    if (!diff) return t("common.unavailable");
    const { start, end } = diff;
    return <>{start} → {end} UTC · {signed.format(diff.delta)} ({diff.percent === null ?
      "% " + t("common.unavailable") : percent.format(diff.percent)})</>;
  }
  const [failedExport, setFailedExport] = useState(false);
  const target = chosen.length ? chosen : ranked;
  function download() {
    setFailedExport(false);
    try {
      const current = snapshot || metric === "subscribers";
      const time = Date.parse(current ? fetchedAt ?? generatedAt : generatedAt);
      const observed = lazy ? new Date(now).toISOString() : Number.isFinite(time) ? new Date(time).toISOString() : "";
      const window = current ? { kind: "snapshot" } :
        metric === "downloads" ? { kind: "lifetime" } :
        metric === "reactions" ? { kind: "rolling", start: new Date(now - 30 * 86400000).toISOString(), end: observed } :
        daily ? { kind: "utc_days", start: dates[0], end: dates.at(-1) } :
        { kind: "utc_days", ...range };
      const csv = rankingCsv(target, metric, { ...window, observed },
        snapshot ? row => change(row.points) : undefined);
      const link = document.createElement("a");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      try {
        link.href = url;
        link.download = "gitdeck-" + metric + ".csv";
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      setFailedExport(true);
    }
  }
  return <>
    <button className="btn ghost" disabled={!target.length || authError || failed || (loading && !limited)}
      onClick={download}>{t(chosen.length ? "ranking.selectedCsv" : "ranking.csv")} ({target.length})</button>
    {(failedExport || authError || failed) && <p role="alert">{t("ranking.csvError")}</p>}
    <p role="status">{period} {t("closed.coverage", { complete: ranked.filter(r => !r.partial && r.value !== null).length, total: rows.length })}
      {" "}{limited ? t("closed.rateLimit") : loading && t("common.loading")}
      {metric === "reactions" && " · " + t("reaction.scope") + " · ≤ 10"}
      {metric === "commits" && " · " + t("activity.info")}
    </p>
    {chosen.length > 0 && <div style={{ overflow: "auto", maxHeight: "18rem" }}>
      <table><caption>{t(labels[metric])} · {period}</caption>
        <thead><tr><th>UTC</th>{chosen.map(r => <th scope="col" key={r.name}>{r.name}
          {r.partial && " · " + t("overview.partial")}</th>)}</tr></thead>
        <tbody>{(timeline.length ? timeline : [""]).map(day => <tr key={day}>
          <th scope="row">{day || t(labels[metric])}</th>
          {chosen.map(r => {
            const n = day ? r.points.get(day) : r.value;
            return <td key={r.name}>{n == null ? t("common.unavailable") :
              <><meter aria-label={r.name + " " + day} max={peak} value={n} /> {n.toLocaleString(language)}</>}</td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>}
    <div style={{ overflow: "auto", maxHeight: "26rem" }}>
      <table><thead><tr><th>{t("ranking.title")} ({selected.length}/4)</th><th>{t("stats.repositories")}</th>
        <th aria-sort={ascending ? "ascending" : "descending"}><button className="btn ghost" onClick={() => setAscending(!ascending)}>
          {t(labels[metric])} {ascending ? "↑" : "↓"}</button></th>
        {snapshot && <th>{t("analytics.net")}</th>}</tr></thead>
        <tbody>{ranked.map(r => <tr key={r.name}>
          <td><input type="checkbox" aria-label={t("ranking.title") + " " + r.name} checked={selected.includes(r.name)}
            disabled={selected.length >= 4 && !selected.includes(r.name)}
            onChange={e => setSelected(e.target.checked ? [...selected, r.name] : selected.filter(n => n !== r.name))} /></td>
          <th scope="row"><button className="btn ghost" onClick={() => open(r.repo)}>{r.name}</button></th>
          <td>{r.value?.toLocaleString(language) ?? "—"} {r.partial && r.value !== null && t("overview.partial")}</td>
          {snapshot && <td>{trend(r.points)}</td>}
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}
