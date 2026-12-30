import { CacheControls } from "./Offline";
import { HistoryPanel } from "./HistoryPanel";
import { useEffect, useRef, useState } from "react";
import { analyticsSync } from "../api/github";
import { useI18n } from "../i18n/I18nProvider";
import type { GhRepo } from "../types/github";

type Status = Awaited<ReturnType<typeof analyticsSync>>;
export function AnalyticsSync({ repos }: { repos: GhRepo[] }) {
  const { t, language } = useI18n();
  const [status, setStatus] = useState<Status>();
  const [draft, setDraft] = useState<Pick<Status, "ids" | "enabled">>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const seq = useRef(0);

  async function refresh(body?: Parameters<typeof analyticsSync>[0]) {
    const id = ++seq.current;
    if (body) setPending(true);
    try {
      const data = await analyticsSync(body);
      if (id !== seq.current) return;
      setStatus(data);
      if (body) setDraft(undefined);
      setError(false);
    } catch {
      if (id === seq.current) setError(true);
    } finally {
      if (id === seq.current) setPending(false);
    }
  }

  useEffect(() => {
    void refresh();
    return () => { seq.current++; };
  }, []);
  useEffect(() => {
    if (pending) return;
    const timer = setInterval(() => void refresh(), status?.running ? 5000 : 120000);
    return () => clearInterval(timer);
  }, [status?.running, pending]);

  const name = (id: string) => repos.find(repo => String(repo.id) === id)?.nameWithOwner ?? id;
  const config = draft ?? status;
  const date = (ms: number | null) => ms ? new Date(ms).toLocaleString(language) : "—";
  return <details className="card">
    <summary>{t("sync.title")} {status?.running && t("sync.running")}</summary>
    {error && <button onClick={() => void refresh()}>{t("sync.failed")} · {t("sync.retry")}</button>}
    {config && status && <>
      <CacheControls />
      <HistoryPanel key={status.ids.join("|")} ids={status.ids} name={name} revision={status.collected} />
      <fieldset disabled={pending}>
        <legend>{t("sync.repos")} ({config.ids.length}/100)</legend>
        <select multiple aria-label={t("sync.repos")} value={config.ids}
          onChange={e => setDraft({ enabled: config.enabled, ids: Array.from(e.target.selectedOptions, o => o.value) })}>
          {repos.filter(r => r.id != null).map(r =>
            <option key={r.id} value={String(r.id)}>{r.nameWithOwner}</option>)}
        </select>
        <label><input type="checkbox" checked={config.enabled}
          onChange={e => setDraft({ ids: config.ids, enabled: e.target.checked })} />{t("sync.daily")}</label>
        <button disabled={!draft || config.ids.length > 100 || (config.enabled && !config.ids.length)}
          onClick={() => void refresh({ ids: config.ids, enabled: config.enabled })}>{t("sync.save")}</button>
        <button disabled={!!draft || !status.ids.length || status.running || !!status.retryAt}
          onClick={() => void refresh({ manual: true })}>{t("sync.now")}</button>
      </fieldset>
      <div role="status">
        {status.resumed && <span>{t("sync.resumed")} · </span>}
        {status.phase && <span>{t(`sync.${status.phase}`)} · </span>}
        {status.source && t(status.source === "manual" ? "sync.manual" : "sync.scheduled")}
        {" · "}{t("sync.attempt")} {date(status.attempt)} · {t("sync.collected")} {date(status.collected)}
        {" · "}{t("sync.next")} {date(status.next)}
        {status.retryAt && <> · {t("sync.retry")} {date(status.retryAt)}</>}
        {status.reason && <> · {status.reason}</>}
        {status.gaps.map(g => <div key={g.id + g.source + g.from}>
          {name(g.id)} · {t(g.source === "snapshot" ? "sync.metrics" : g.source === "activity" ? "sync.events" : `repoDetails.${g.source}`)} · {g.from} – {g.to} · {t(g.expired ? "sync.expired" : "sync.unknown")}
        </div>)}
        {status.intervals.map(i => <div key={i.id + i.from}>
          {name(i.id)} · {t("sync.stars")} · {i.from} – {i.to} · {i.change > 0 && "+"}{i.change}
        </div>)}
        {status.events.map(e => <div key={e.id + e.from}>
          {name(e.id)} · {t("sync.events")} · {e.from} – {e.to} · {t("sync.recorded")}
        </div>)}
        {status.result && (["repositories", "metrics"] as const).map(key => {
          const c = status.result![key];
          return <div key={key}>{t(key === "metrics" ? "sync.metrics" : "sync.repos")} · {t("sync.recorded")} {c.recorded}/{c.requested}
            {" · "}{t("sync.unavailable")} {c.unavailable} · {t("sync.failed")} {c.failed}</div>;
        })}
      </div>
    </>}
  </details>;
}
