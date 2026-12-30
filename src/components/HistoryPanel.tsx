import { useEffect, useState } from "react";
import { fetchHistory } from "../api/github";
import { useI18n } from "../i18n/I18nProvider";
import { firstDay } from "../utils/history";
import { historyCsv, metrics, type Metric, type Report } from "../utils/historyReport";
import { day, utc } from "../utils/recovery";
import { MiniChart } from "./MiniChart";

function download(data: Report) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([historyCsv(data)], { type: "text/csv;charset=utf-8" }));
  link.download = data.metric + "-" + data.total.from + "-" + data.total.to + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const signed = (n: number) => (n > 0 ? "+" : "") + n;
export function HistoryPanel({ ids, name, revision, local }: {
  local?: string; ids: string[]; name: (id: string) => string; revision: number | null;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [metric, setMetric] = useState<Metric>("stars");
  const today = utc(Date.now());
  const min = firstDay(today);
  const [from, setFrom] = useState(utc(Date.now() - 29 * day));
  const [to, setTo] = useState(today);
  const [result, setResult] = useState<{ key: string; data?: Report }>();
  const [retry, setRetry] = useState(0);
  const query = new URLSearchParams({ metric, from, to });
  if (id) query.set("id", id);
  const url = query.toString();
  const key = JSON.stringify([url, revision, retry, ids]);
  const valid = !!ids.length && from >= min && from <= to && to <= today;
  useEffect(() => {
    if (!open || !valid) return;
    const controller = new AbortController();
    const { signal } = controller;
    fetchHistory(url, signal, local).then(data => {
      if (!signal.aborted) setResult({ key, data });
    }).catch(() => { if (!signal.aborted) setResult({ key }); });
    return () => controller.abort();
  }, [open, valid, url, key, local]);
  const data = result?.key === key ? result.data : undefined;
  const labels = { stars: t("metric.stars"), forks: t("metric.forks"), views: t("repoDetails.views"),
    clones: t("repoDetails.clones"), downloads: t("repoDetails.releaseDownloads"), commits: t("repoDetails.commits") };
  const total = data?.total;
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t("history.title")} · UTC</summary>
    {!ids.length ? t("history.save") : <>
      <select aria-label={t("sync.repos")} value={id} onChange={e => setId(e.target.value)}>
        <option value="">{t("history.all")} ({ids.length})</option>
        {ids.map(i => <option key={i} value={i}>{name(i)}</option>)}
      </select>
      <select aria-label={t("sync.metrics")} value={metric} onChange={e => setMetric(e.target.value as Metric)}>
        {metrics.map(m => <option key={m} value={m}>{labels[m]}</option>)}
      </select>
      <div>{[30, 90, 365].map(n => <button key={n} onClick={() => {
        setFrom(utc(Date.parse(today) - (n - 1) * day));
        setTo(today);
      }}>{n}</button>)}
        <input aria-label="UTC ≥" type="date" min={min} max={to} value={from} onChange={e => setFrom(e.target.value)} />
        – <input aria-label="UTC ≤" type="date" min={from || min} max={today} value={to} onChange={e => setTo(e.target.value)} />
      </div>
      {!valid ? min + " ≤ … ≤ " + today : !data || !total ? result?.key === key
        ? <button onClick={() => setRetry(retry + 1)}>{t("sync.failed")} · {t("sync.retry")}</button>
        : t("common.loading") : <>
        <button onClick={() => download(data)}>CSV</button>{" "}
        {t(data.resolution === "daily" ? "sync.daily" : data.resolution === "weekly" ? "digest.weekly" : "digest.monthly")}
        {metric === "downloads" && <div>{t("history.interval")}</div>}
        <p>{labels[metric]} <strong>{total.value ?? t("sync.unavailable")}</strong>
          {total.net !== null && " (Δ " + signed(total.net) + ")"} · {t("history.coverage")} {total.covered}/{total.days}
          {total.partial && " · " + t("sync.partial")} · {t("sync.collected")} {total.latest ?? "—"}</p>
        <p>{t("history.prior")} · {data.difference === null ? t("history.none") :
          data.previous?.from + " – " + data.previous?.to + " · Δ " + signed(data.difference)}</p>
        {data.rows.some(r => !r.partial) && <MiniChart history title={labels[metric]} values={data.rows.map(r => r.partial ? null : r.value)} />}
        <div style={{ overflow: "auto", maxHeight: 340 }}>
          <table><thead><tr><th>UTC</th><th>{labels[metric]}</th><th>{t("history.coverage")}</th>
            <th>{t("sync.collected")}</th></tr></thead>
            <tbody>{data.rows.map(r => <tr key={r.from}>
              <td>{r.from}{r.to !== r.from && " – " + r.to}</td>
              <td>{r.value ?? "—"} {r.revised && t("history.revised")}</td>
              <td>{r.covered}/{r.days} {r.partial && t("sync.partial")}
                {!!r.missing.length && <details><summary>{t("sync.unavailable")}</summary>{r.missing.join(", ")}</details>}</td>
              <td>{r.start && r.start !== r.end && r.start + " – "}{r.end ?? "—"}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </>}
  </details>;
}
