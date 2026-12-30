import { useChoice } from "../SavedViews";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../types/github";
import { releaseActivity } from "../../utils/releaseActivity";

export function ReleaseActivity({ repos, insights, now }: {
  repos: GhRepo[]; insights: RepoInsight[]; now: number;
}) {
  const { t, language } = useI18n();
  const [days, setDays] = useChoice("releaseDays", 30);
  const [kind, setKind] = useChoice("releaseKind", "all");
  const { rows, chart, total, partial } = releaseActivity(
    repos.map(r => r.nameWithOwner), insights, days, kind, now
  );
  const peak = Math.max(1, ...chart.map(b => b.count));
  function cells(data: typeof total) {
    return <>
      <td>{data?.count ?? "—"}</td>
      <td>{data?.latest == null ? "—" : new Date(data.latest).toISOString().slice(0, 10)}</td>
      <td>{data?.age ?? "—"}</td>
      <td>{data?.interval?.toLocaleString(language, { maximumFractionDigits: 3 }) ?? "—"}</td>
    </>;
  }
  return <details className="insight-card">
    <summary>{t("cadence.title")}</summary>
    <p>{t("cadence.scope")}</p>
    <label>{t("cadence.days")} <select value={days} onChange={e => setDays(Number(e.target.value))}>
      {[7, 30, 90, 365].map(n => <option key={n}>{n}</option>)}
    </select></label>{" "}
    <select aria-label={t("repoDetails.releases")} value={kind} onChange={e => setKind(e.target.value)}>
      <option value="all">{t("common.all")}</option>
      <option value="stable">{t("repoDetails.filterStable")}</option>
      <option value="pre">{t("downloads.pre")}</option>
    </select>
    {partial && <p>{t("downloads.partial")}</p>}
    {!!total?.count && <figure style={{ marginInline: 0 }}>
      <div style={{ display: "flex", height: 80, alignItems: "end" }}>
        {chart.map(b => <span key={b.date} title={b.date + " · " + b.count}
          style={{ flex: 1, background: "currentColor", height: 100 * b.count / peak + "%" }} />)}
      </div>
      <figcaption style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{chart[0].date}</span>{t("cadence.count")} ≤ {peak}<span>{chart[days - 1].date}</span>
      </figcaption>
    </figure>}
    <div style={{ overflowX: "auto" }}>
      <table>
        <thead><tr><th>{t("stats.repositories")}</th><th>{t("cadence.count")}</th>
          <th>{t("cadence.latest")}</th><th>{t("cadence.age")}</th><th>{t("cadence.gap")}</th></tr></thead>
        <tbody>
          <tr><th>{t("common.total")}</th>{cells(total)}</tr>
          {rows.map(r => <tr key={r.name}>
            <td><a href={"https://github.com/" + r.name + "/releases"} target="_blank" rel="noreferrer">{r.name}</a>{" "}
              {!r.stats ? t(r.denied ? "metrics.denied" : "metrics.failed")
                : r.partial ? t("downloads.partial") : r.empty ? t("downloads.empty") : null}</td>
            {cells(r.stats)}
          </tr>)}
        </tbody>
      </table>
    </div>
  </details>;
}
