import { AgentMonitor } from "./AgentMonitor";
import { Ranking } from "./Ranking";
import { ActionRuns } from "./ActionRuns";
import { ActivityDetails } from "./ActivityDetails";
import { ReactionDetails } from "./ReactionDetails";
import { TrafficDetails } from "./TrafficDetails";
import { ReleaseActivity } from "./ReleaseActivity";
import { DownloadDetails } from "./DownloadDetails";
import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../types/github";
import { analytics, netChange } from "../../utils/analytics";

const labels = {
  subscribers: "analytics.subscribers",
  stars: "stats.totalStars", forks: "stats.totalForks",
  downloads: "repoDetails.releaseDownloads", views: "repoDetails.views14",
} as const;

export function AnalyticsSummary(props: {
  repos: GhRepo[]; insights: RepoInsight[]; github: boolean; fetchedAt: string;
  generatedAt: string; loading: boolean; authError: boolean; failed: boolean;
  open: (repo: GhRepo) => void;
}) {
  const { t, language } = useI18n();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const { rows, metrics } = analytics(props.repos, props.insights, props.github, props.fetchedAt, props.generatedAt, now);
  if (!rows.length) return <p>{t("stats.repositories")} · 0</p>;
  const signed = new Intl.NumberFormat(language, { signDisplay: "exceptZero" });
  function change(group: GhRepo[]) {
    const delta = netChange(group);
    return delta ? <span>{delta.start} → {delta.end} UTC · {t("repoDetails.stars")} {signed.format(delta.stars)} · {t("repoDetails.forks")} {signed.format(delta.forks)}</span> : "—";
  }
  return <>
    <details>
      <summary>{t("stats.repositories")} · {rows.length}</summary>
      {rows.map(r => <button key={r.nameWithOwner} className="btn ghost" onClick={() => props.open(r)}>{r.nameWithOwner}</button>)}
    </details>
    <section className="stats">
      {metrics.map(m => {
        const remote = m.window !== "current";
        const pending = remote && props.github && props.loading;
        const reason = m.status === "unsupported" ? t("analytics.unsupported")
          : m.status === "denied" ? t("metrics.denied") : t("metrics.failed");
        return <div className="stat" key={m.unit}>
          <div className="k">{t(labels[m.unit])}{m.window === "lifetime" && " · " + t("analytics.lifetime")}</div>
          <div className="v">{pending ? "…" : m.value?.toLocaleString(language) ?? "—"}</div>
          <div className="sub">
            {pending ? t("common.loading") : remote && props.authError ? t("analytics.auth")
              : m.value === null ? reason : m.status === "partial" ? t("overview.partial") : null}
            {!pending && m.status !== "unsupported" && <> {m.measured}/{m.selected}</>}
            {(m.stale || (remote && props.failed && m.value !== null)) && <> · {t("analytics.stale")}</>}
            {!pending && m.retrievedAt && <div>{new Date(m.retrievedAt).toLocaleString(language)}</div>}
          </div>
        </div>;
      })}
    </section>
    {props.github && !props.loading && <Ranking {...props} rows={rows} />}
    {props.github && <details>
      <summary>{t("repoDetails.stars")} · {t("repoDetails.forks")} · {t("analytics.subscribers")}</summary>
      <p>{t("analytics.net")} · {change(rows)}</p>
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead><tr>
            <th>{t("stats.repositories")}</th><th>{t("repoDetails.stars")}</th>
            <th>{t("repoDetails.forks")}</th><th>{t("analytics.subscribers")}</th>
            <th>{t("analytics.net")}</th>
          </tr></thead>
          <tbody>{rows.map(repo => <tr key={repo.nameWithOwner}>
            <th scope="row"><a href={repo.url} target="_blank" rel="noreferrer">{repo.nameWithOwner}</a></th>
            {[repo.stargazerCount, repo.forkCount, repo.subscriberCount].map((count, i) =>
              <td key={i}>{count?.toLocaleString(language) ?? "—"}</td>)}
            <td>{change([repo])}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
    {props.github && !props.loading && <ActionRuns rows={rows} />}
    {!props.loading && props.github && <AgentMonitor key={JSON.stringify(rows.map(r => r.nameWithOwner))} names={rows.map(r => r.nameWithOwner)} />}
    {!props.loading && (props.github ? <ActivityDetails key={JSON.stringify(rows.map(r => r.nameWithOwner))} rows={rows} /> :
      <p>{t("activity.title")} · {t("analytics.unsupported")}</p>)}
    {props.github && !props.loading && <ReactionDetails key={JSON.stringify(rows.map(r => r.nameWithOwner))} rows={rows} />}
    {props.github && !props.loading && <TrafficDetails rows={rows} insights={props.insights} generatedAt={props.generatedAt} />}
    {props.github && !props.loading && <ReleaseActivity repos={rows} insights={props.insights} now={now} />}
    {props.github && !props.loading && <DownloadDetails rows={rows} insights={props.insights} now={now} />}
  </>;
}
