import { TrafficDetails } from "./TrafficDetails";
import { DownloadDetails } from "./DownloadDetails";
import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../types/github";
import { analytics } from "../../utils/analytics";

const labels = {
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
    {props.github && !props.loading && <TrafficDetails rows={rows} insights={props.insights} generatedAt={props.generatedAt} />}
    {props.github && !props.loading && <DownloadDetails rows={rows} insights={props.insights} now={now} />}
  </>;
}
