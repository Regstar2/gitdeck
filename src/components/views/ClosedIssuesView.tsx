import { useChoice } from "../SavedViews";
import { fetchForSession } from "../../api/github";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import { presetRange, rangeBounds, summarizeClosedIssues, utcDay, type ClosedIssueGroup } from "../../utils/closedIssues";

interface Props {
  account: string;
  names: string[];
  visible: string[];
  refresh: number;
}

export function ClosedIssuesView({ account, names, visible, refresh }: Props) {
  const { t, language } = useI18n();
  const [enabled, setEnabled] = useState(false);
  const [preset, setPreset] = useChoice("period", "30");
  const [custom, setCustom] = useChoice("custom", presetRange(30));
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; groups?: ClosedIssueGroup[] }>();
  const lastRefresh = useRef({ refresh, retry });
  const range = preset === "custom" ? custom : presetRange(Number(preset));
  const { start, end } = range;
  const valid = Boolean(rangeBounds(range)) && end <= utcDay();
  // Sorting avoids refetches when only the overview's sort order or pagination changes.
  const scope = JSON.stringify([...new Set(names.map(name => name.toLowerCase()))].sort());
  const key = JSON.stringify([account, start, end, scope, refresh, retry]);

  useEffect(() => {
    if (!enabled || !valid) return;
    const controller = new AbortController();
    const fresh = lastRefresh.current.refresh !== refresh || lastRefresh.current.retry !== retry;
    lastRefresh.current = { refresh, retry };
    const repos: string[] = JSON.parse(scope);
    if (!repos.length) { setResult({ key, groups: [] }); return; }
    fetchForSession("/api/closed-issues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account, repos, start, end, fresh }),
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error();
      const data: { ok: boolean; groups: ClosedIssueGroup[] } = await response.json();
      if (!data.ok || !Array.isArray(data.groups)) throw new Error();
      if (!controller.signal.aborted) setResult({ key, groups: data.groups });
    }).catch(() => { if (!controller.signal.aborted) setResult({ key }); });
    return () => controller.abort();
  }, [enabled, valid, account, start, end, scope, key, refresh, retry]);

  const active = result?.key === key ? result : undefined;
  const summary = active?.groups && summarizeClosedIssues(names, active.groups, range);
  const number = (value: number) => value.toLocaleString(language);
  const rowByRepo = new Map(summary?.rows.map(row => [row.repo, row]));
  const max = Math.max(1, ...(summary?.trend.map(row => row.count) ?? []));
  return <section className="stat" style={{ marginBlock: 12, overflowWrap: "anywhere" }}>
    <h3>{t("closed.title")}</h3>
    <p>{t("closed.definition")}</p>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <label>{t("closed.period")}{" "}
        <select value={preset} onChange={event => {
          if (event.target.value === "custom") setCustom(range);
          setPreset(event.target.value);
        }}>
          <option value="7">{t("closed.lastDays", { days: 7 })}</option>
          <option value="30">{t("closed.lastDays", { days: 30 })}</option>
          <option value="90">{t("closed.lastDays", { days: 90 })}</option>
          <option value="custom">{t("closed.custom")}</option>
        </select>
      </label>
      {preset === "custom" && <>
        <label>{t("closed.start")} <input type="date" value={start} max={utcDay()}
          onChange={event => setCustom({ start: event.target.value, end })} /></label>
        <label>{t("closed.end")} <input type="date" value={end} max={utcDay()}
          onChange={event => setCustom({ start, end: event.target.value })} /></label>
      </>}
      <span>{valid ? `${start} – ${end} (UTC)` : t("closed.invalid")}</span>
      {!enabled ? <button className="btn ghost" disabled={!valid} onClick={() => setEnabled(true)}>{t("closed.load")}</button>
        : <button className="btn ghost" disabled={!valid} onClick={() => setRetry(value => value + 1)}>{t("closed.refresh")}</button>}
    </div>
    {enabled && valid && (!active ? <p role="status">{t("common.loadingEllipsis")}</p>
      : !summary ? <p role="alert">{t("common.unavailable")}</p>
        : <>
          <div className="k">{t("closed.total")}</div>
          <div className="v" aria-live="polite">
            {summary.total === null || (summary.partial && summary.total === 0)
              ? t("common.unavailable") : number(summary.total) + (summary.partial ? "+" : "")}
          </div>
          <p role={summary.partial ? "alert" : undefined}>{t("closed.coverage", { complete: summary.complete, total: summary.rows.length })}
            {summary.partial && ` · ${t("overview.partial")}`}</p>
          {summary.partial ? <p>{t("closed.noTrend")}</p> : summary.trend.length > 0 && names.length > 0 && <>
            <h4>{t("closed.trend")}</h4>
            <div style={{ display: "grid", gap: 4 }}>
              {summary.trend.map(row => <div key={row.start} style={{
                display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto", gap: 8, alignItems: "center",
              }}>
                <small>{row.start === row.end ? row.start : `${row.start} – ${row.end}`}</small>
                <progress style={{ width: "100%" }} aria-label={`${row.start} – ${row.end}`} max={max} value={row.count} />
                <span>{number(row.count)}</span>
              </div>)}
            </div>
          </>}
          {visible.length > 0 && <div style={{ overflowX: "auto" }}>
            <h4>{t("closed.breakdown")}</h4>
            <table style={{ width: "100%", textAlign: "left", borderSpacing: "10px 6px" }}>
              <thead><tr><th>{t("stats.repositories")}</th><th>{t("closed.total")}</th></tr></thead>
              <tbody>{visible.map(repo => {
                const row = rowByRepo.get(repo.toLowerCase());
                return <tr key={repo}><td>{repo}</td><td>{row?.count != null
                  ? number(row.count) : t(`closed.${row?.status === "complete" ? "unavailable" : row?.status ?? "unavailable"}`)}</td></tr>;
              })}</tbody>
            </table>
          </div>}
        </>)}
  </section>;
}
