import { useMemo } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../types/github";
import { traffic } from "../../utils/traffic";

export function TrafficDetails({ rows, insights, generatedAt }: {
  rows: GhRepo[]; insights: RepoInsight[]; generatedAt: string;
}) {
  const { t, language } = useI18n();
  const data = useMemo(() => traffic(rows, insights, generatedAt), [rows, insights, generatedAt]);
  const number = (n?: number | null) => n?.toLocaleString(language) ?? "—";
  const labels = { views: t("repoDetails.views14"), clones: t("repoDetails.clones14") };
  return <details className="insight-card">
    <summary>{t("repoDetails.traffic")} · {data.metrics.map(m =>
      labels[m.key] + " " + number(m.total)).join(" · ")}</summary>
    <p>{t("traffic.coverage")}</p>
    <div className="repo-detail-traffic-grid">
      {data.metrics.map(m => <section key={m.key} className="repo-detail-traffic-card">
        <b>{labels[m.key]} · {number(m.total)}</b>
        <div>{m.reporting}/{data.rows.length} · {t("metrics.denied")} {m.denied}
          {" · "}{t("common.unavailable")} {data.rows.length - m.reporting - m.denied}</div>
        <small>UTC</small>
        {m.daily.map(d => <div key={d.date} style={{
          display: "grid", gridTemplateColumns: "auto 1fr auto auto", gap: 8, alignItems: "center",
          fontSize: 12, fontVariantNumeric: "tabular-nums",
        }}>
          <time>{d.date}</time>
          <span style={{ height: 7, borderRadius: 3, background: m.key === "views" ? "#539bf5" : "#39b980",
            width: ((d.total ?? 0) / m.peak * 100) + "%" }} />
          <b>{number(d.total)}</b><span>{d.reporting}/{data.rows.length}</span>
        </div>)}
      </section>)}
    </div>
    {data.rows.map(row => <div key={row.name} className="insight-card">
      <a href={"https://github.com/" + row.name + "/graphs/traffic"} target="_blank" rel="noreferrer">{row.name} ↗</a>
      {data.metrics.map(({ key }) => {
        const metric = row[key];
        return <div key={key}>{labels[key]} · {metric.count == null
          ? t(metric.error === "denied" ? "metrics.denied" : "metrics.failed")
          : <>{number(metric.count)} · {t(key === "views" ? "repoDetails.uniqueVisitors" : "repoDetails.uniqueCloners",
            { count: number(metric.uniques) })}</>}</div>;
      })}
    </div>)}
  </details>;
}