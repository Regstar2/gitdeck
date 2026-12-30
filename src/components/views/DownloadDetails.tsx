import { useChoice } from "../SavedViews";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo, RepoInsight } from "../../types/github";
import { windowTotal } from "../../utils/downloads";

export function DownloadDetails({ rows, insights, now }: {
  rows: GhRepo[]; insights: RepoInsight[]; now: number;
}) {
  const { t, language } = useI18n();
  const [days, setDays] = useChoice("downloadDays", 30);
  const byRepo = new Map(insights.map(i => [i.repo.toLowerCase(), i]));
  const data = rows.map(({ nameWithOwner: name }) => {
    const insight = byRepo.get(name.toLowerCase());
    const releases = insight?.releaseRows;
    const total = insight?.totalDownloads ?? null;
    const period = releases && total !== null ? windowTotal(releases, days, now) : null;
    return { name, insight, releases, total, period };
  });
  const known = data.flatMap(r => r.period === null ? [] : [r.period]);
  const number = (value: number | null) => value?.toLocaleString(language) ?? "—";
  const label = t("downloads.window", { days });
  return <details className="insight-card">
    <summary>{t("repoDetails.releaseDownloads")} · {t("analytics.lifetime")}</summary>
    <p>{t("downloads.scope")}</p>
    <label>{label} <select value={days} onChange={e => setDays(Number(e.target.value))}>
      {[7, 30, 90, 365].map(n => <option key={n}>{n}</option>)}
    </select></label>
    <strong> {number(known.length ? known.reduce((a, b) => a + b) : null)}
      {" "}({known.length}/{rows.length}) {known.length < rows.length && t("downloads.partial")}</strong>
    {data.map(({ name, insight, releases, total, period }) => <details key={name}>
      <summary>{name} · {t("analytics.lifetime")} {number(total)} · {label} {number(period)}</summary>
      {!releases ? t(insight?.releasesError === "denied" ? "metrics.denied" : "metrics.failed")
        : total === null ? t("downloads.partial") : !releases.length ? t("downloads.empty") : null}
      {releases?.map(r => <details key={r.id}>
        <summary>{r.tag || r.id} {r.prerelease && t("downloads.pre")} · {new Date(r.published).toLocaleDateString(language)} · {number(r.total)}</summary>
        {r.tag && <a href={"https://github.com/" + name + "/releases/tag/" + encodeURIComponent(r.tag)} target="_blank" rel="noreferrer">GitHub ↗</a>}
        {!r.assets.length && r.total === 0 && t("downloads.files")}
        {r.assets.map(a => <div key={a.id}>{a.name} · {number(a.count)}</div>)}
      </details>)}
    </details>)}
  </details>;
}
