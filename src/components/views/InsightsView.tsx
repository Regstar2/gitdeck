import type { GhRepo, RepoInsight } from "../../types/github";
import { formatNumber, formatRelativeTime } from "../../utils/format";
import { useI18n } from "../../i18n/I18nProvider";

interface InsightsViewProps {
  onScore?: (repo: string) => void;
  status: "loading" | "ready" | "failed";
  insights: RepoInsight[];
  reposByName: Map<string, GhRepo>;
  onRepoClick: (repo: GhRepo) => void;
  emptyTitleKey?: "insights.emptyTitle" | "alerts.emptyTitle";
  emptyTextKey?: "insights.emptyText" | "alerts.emptyText";
}

export function InsightsView({
  onScore,
  status,
  insights,
  reposByName,
  onRepoClick,
  emptyTitleKey = "insights.emptyTitle",
  emptyTextKey = "insights.emptyText",
}: InsightsViewProps) {
  const { language, t } = useI18n();
  if (status !== "ready") {
    return <div className="empty">{t(status === "loading" ? "common.loading" : "metrics.failed")}</div>;
  }
  if (!insights.length) {
    return <div className="empty"><div className="big">{t(emptyTitleKey)}</div><div>{t(emptyTextKey)}</div></div>;
  }

  return (
    <div className="insights-list">
      {insights.map((insight) => {
        const repo = reposByName.get(insight.repo);
        if (!repo) return null;
        const label = language === "ru"
          ? { strong: "Хорошо", watch: "Требует внимания", risky: "Риск" }[insight.healthLabel]
          : insight.healthLabel;
        return (
          <article className="insight-card" key={insight.repo} onClick={() => onRepoClick(repo)} onKeyDown={(event) => event.key === "Enter" && onRepoClick(repo)} tabIndex={0}>
            <div className="insight-head">
              <div>
                <strong>{insight.repo}</strong>
                <span>{t("insights.health", { score: insight.healthScore, label })}</span>
              </div>
              <button type="button" className={`health-pill ${insight.healthLabel}`}
                onKeyDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); onScore?.(insight.repo); }}>{label}</button>
            </div>
            <div className="insight-meta">
              <span>{t("insights.openIssues", { count: insight.issueCount })}</span>
              <span>{t("insights.stale", { count: insight.staleIssueCount })}</span>
              <span>{insight.viewsCount == null
                ? `${t("repoDetails.views")}: ${t(insight.viewsError === "denied" ? "metrics.denied" : "metrics.failed")}`
                : t("insights.views", { count: formatNumber(insight.viewsCount) })}</span>
              <span>{insight.totalDownloads == null
                ? `${t("repoDetails.releaseDownloads")}: ${t(insight.releasesError === "denied" ? "metrics.denied" : "metrics.failed")}`
                : t("insights.downloads", { count: formatNumber(insight.totalDownloads) })}</span>
              {insight.securityAlertsCount > 0 ? <span>{t("insights.securityAlerts", { count: formatNumber(insight.securityAlertsCount) })}</span> : null}
              <span>{t("repo.pushed", { time: repo.pushedAt ? formatRelativeTime(repo.pushedAt, Date.now(), language) : "-" })}</span>
            </div>
            {insight.securityAlertsUnavailable ? (
              <div className="insight-section">
                <h4>{t("insights.securityStatus")}</h4>
                <p>{t("insights.securityUnavailable")}</p>
              </div>
            ) : null}
            {insight.alerts.length ? (
              <div className="insight-section">
                <h4>{t("insights.alerts")}</h4>
                {insight.alerts.map((item) => <p key={item}>{item}</p>)}
              </div>
            ) : null}
            {insight.opportunities.length ? (
              <div className="insight-section">
                <h4>{t("insights.opportunities")}</h4>
                {insight.opportunities.map((item) => <p key={item}>{item}</p>)}
              </div>
            ) : null}
            {insight.correlations.length ? (
              <div className="insight-section">
                <h4>{t("insights.correlation")}</h4>
                {insight.correlations.map((item) => <p key={item}>{item}</p>)}
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
