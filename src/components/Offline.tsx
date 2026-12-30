import { useEffect, useRef, useState, type ReactNode } from "react";
import { logoutAuth, offlineState, type AccountSummary } from "../api/github";
import { useAccounts } from "../contexts/AccountContext";
import { useI18n } from "../i18n/I18nProvider";
import { retention, type OfflineState } from "../utils/offline";
import { HistoryPanel } from "./HistoryPanel";

function Controls({ data, change }: {
  data: OfflineState; change: (days: number, clear: boolean) => void;
}) {
  const { t } = useI18n();
  return <div>
    <label>{t("offline.days")} <select value={data.days} onChange={e => change(Number(e.target.value), false)}>
      {retention.map(n => <option key={n}>{n}</option>)}
    </select></label>
    <button onClick={() => change(data.days, true)}>{t("offline.clear")}</button>
  </div>;
}

function useCache(id: string) {
  const [data, set] = useState<OfflineState>();
  const [failed, fail] = useState(false);
  const seq = useRef(0);
  async function load(days?: number, clear = false) {
    const n = ++seq.current;
    try {
      const result = await offlineState(id, days === undefined ? undefined : { days, clear });
      if (n === seq.current && result.account === id) { set(result); fail(false); }
    } catch {
      if (n === seq.current) { set(undefined); fail(true); }
    }
  }
  useEffect(() => () => { seq.current++; }, [id]);
  return { data, load, failed };
}

export function CacheControls() {
  const { active } = useAccounts();
  const { t } = useI18n();
  const { data, load, failed } = useCache(active?.id ?? "");
  return <details onToggle={e => { if (e.currentTarget.open && active) void load(); }}>
    <summary>{t("offline.days")}</summary>
    {failed || active?.ephemeral ? t("offline.unsupported") : data && <Controls data={data} change={load} />}
  </details>;
}

export function OfflineBoundary({ account, children }: { account: AccountSummary; children: ReactNode }) {
  const { t } = useI18n();
  const { data, load, failed } = useCache(account.id);
  const [show, setShow] = useState(!account.sessionId);
  useEffect(() => {
    const check = () => { setShow(true); void load(); };
    if (!account.sessionId) check();
    window.addEventListener("gitdeck-offline", check);
    return () => window.removeEventListener("gitdeck-offline", check);
  }, [account.sessionId]);
  const stale = data?.status === "network" || data?.status === "quota";
  useEffect(() => {
    if (!stale) return;
    const refresh = () => void load();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [stale]);
  if (!show || data?.status === "online") return children;
  const cached = data?.cached;
  return <main className="card" style={{ maxWidth: 960, margin: "2rem auto", overflow: "auto" }}>
    <h2>{account.login} · {t("history.title")}</h2>
    <p role="status">{failed ? t("sync.failed") : !data ? t("common.loading") :
      data.status === "denied" ? t("offline.denied") : data.status === "quota" ? t("offline.quota") : t("offline.network")}</p>
    <button onClick={() => window.location.reload()}>{t("sync.retry")}</button>
    <button onClick={async () => {
      if (window.confirm(t("auth.signOutMessage", { name: account.login ?? account.label }))) {
        await logoutAuth();
        window.location.reload();
      }
    }}>{t("common.signOut")}</button>
    {stale && data && <>
      <Controls data={data} change={load} />
      {data.ids.length > 0 && <HistoryPanel local={account.id} ids={data.ids} revision={null}
        name={id => cached?.rows.find(r => r.id === id)?.name ?? id} />}
      {!cached ? <p>{t("offline.empty")}</p> : <>
        <p>{t("sync.collected")} {cached.at} · {t("sync.repos")} {cached.rows.length}/{cached.total}</p>
        <table><thead><tr><th>{t("sync.repos")}</th><th>{t("metric.stars")}</th><th>{t("metric.forks")}</th></tr></thead>
          <tbody>{cached.rows.map(row => <tr key={row.id}><td>{row.name}</td>
            <td>{row.stars ?? "—"}</td><td>{row.forks ?? "—"}</td></tr>)}</tbody>
        </table>
      </>}
    </>}
  </main>;
}
