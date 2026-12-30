import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/I18nProvider";
import { changes, deliver, desktopKey, enable, inboxEvents, permission } from "../utils/desktop";
import type { GhNotification, GhRepo } from "../types/github";
import { checkProjects } from "../api/projectAlerts";
import { alertKey, updateEntry, configure, empty, rules, type State } from "../utils/projectAlerts";

function toggle<T>(values: T[], value: T) {
  return values.includes(value) ? values.filter(v => v !== value) : [...values, value];
}

export function ProjectAlerts({ scope, repos, feed }: { scope: string; repos: GhRepo[]; feed?: GhNotification[] }) {
  const { t } = useI18n();
  const key = alertKey(scope);
  const names = repos.map(r => r.nameWithOwner);
  const [state, setState] = useState<State>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved) return configure(saved, {});
    } catch { /* Start with no enabled rules. */ }
    return empty();
  });
  const [filter, setFilter] = useState("");
  const [repo, setRepo] = useState("");
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const desktop = desktopKey(scope);
  const [status, setStatus] = useState(permission);
  const [enabled, setEnabled] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    function sync() {
      setStatus(permission());
      try { setEnabled(!!localStorage.getItem(desktop)); }
      catch { setMessage(t("local.storage")); }
    }
    sync();
    function storage(event: StorageEvent) {
      sync();
      if (event.key === key || event.key === null) {
        try { setState(event.newValue ? configure(JSON.parse(event.newValue), {}) : empty()); }
        catch { setState(empty()); }
      }
    }
    window.addEventListener("storage", storage);
    window.addEventListener("focus", sync);
    return () => {
      alive.current = false;
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", sync);
    };
  }, [desktop, key, t]);

  async function toggleDesktop() {
    try {
      if (enabled) localStorage.removeItem(desktop);
      else {
        const result = await enable();
        if (!alive.current) return;
        setStatus(result);
        if (result !== "granted") return;
        localStorage.setItem(desktop, String(Date.now()));
      }
      setEnabled(!enabled);
    } catch { setMessage(t("local.storage")); }
  }

  useEffect(() => {
    if (!feed || !enabled) return;
    void deliver(scope, inboxEvents(feed), repos.map(r => r.nameWithOwner), () => alive.current, t("tabs.inbox"));
  }, [scope, feed, repos, enabled, t]);

  function save(next: State, status = "") {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setState(next);
      setMessage(status);
    } catch { setMessage(t("local.storage")); }
  }

  async function check() {
    const { signal } = controller.current = new AbortController();
    setBusy(true);
    setMessage("");
    try {
      const snapshot = localStorage.getItem(key);
      const result = await checkProjects(state, names, signal);
      if (!signal.aborted && localStorage.getItem(key) === snapshot) {
        save(result.state, t(result.partial ? "local.partial" : "local.done"));
        void deliver(scope, changes(state, result.state), names, () => alive.current, t("tabs.inbox"));
      }
    } catch { if (!signal.aborted) setMessage(t("local.partial")); }
    finally { if (!signal.aborted) setBusy(false); }
  }

  const selected = state.repos.filter(name => names.includes(name));
  const entries = state.entries.filter(e => selected.includes(e.repo));
  const visible = entries.filter(e => (!filter || filter === e.rule) && (!repo || repo === e.repo) && (!unread || !e.read));
  return <details className="card" style={{ padding: 12, marginBottom: 12 }}>
    <summary style={{ cursor: "pointer" }}>{t("local.title")} · {t("local.unread")} {entries.filter(e => !e.read).length}/{entries.length}</summary>
    <p>{t("local.help")}</p>
    <label><input type="checkbox" checked={enabled}
      disabled={!enabled && (status === "denied" || status === "unsupported")}
      onChange={toggleDesktop} /> {t("desktop.title")}</label>
    <p role="status">{t(`desktop.${status}`)} {t("desktop.help")}</p>
    <fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {rules.map(rule => <label key={rule}><input type="checkbox" checked={state.enabled.includes(rule)}
          onChange={() => save(configure(state, { enabled: toggle(state.enabled, rule) }))} /> {t(`local.${rule}`)}</label>)}
        {state.enabled.includes("milestones") && <label>{t("local.days")} <input type="number" min={0} max={90}
          value={state.days} onChange={e => save(configure(state, { days: Math.min(90, Math.max(0, Math.floor(+e.target.value))) }))} /></label>}
      </div>
      <details>
        <summary>{t("tabs.repositories")} ({selected.length})</summary>
        <div style={{ maxHeight: 180, overflowY: "auto" }}>
          {names.map(name => <label key={name} style={{ display: "block" }}>
            <input type="checkbox" checked={selected.includes(name)}
              onChange={() => { setRepo(""); save(configure(state, { repos: toggle(state.repos, name) })); }} /> {name}
          </label>)}
        </div>
      </details>
      <button className="btn" disabled={!selected.length || !state.enabled.length} onClick={check}>
        {t(busy ? "common.loadingEllipsis" : "local.check")}
      </button> <span role="status">{message}</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <select aria-label={t("local.all")} value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">{t("local.all")}</option>
          {rules.map(rule => <option key={rule} value={rule}>{t(`local.${rule}`)}</option>)}
        </select>
        <select aria-label={t("tabs.repositories")} value={repo} onChange={e => setRepo(e.target.value)}>
          <option value="">{t("tabs.repositories")}</option>
          {selected.map(name => <option key={name}>{name}</option>)}
        </select>
        <label><input type="checkbox" checked={unread} onChange={() => setUnread(!unread)} /> {t("local.unread")}</label>
      </div>
      {visible.map(e => <p key={e.repo + "/" + e.path}>
        <strong>{t(e.read ? "local.read" : "local.unread")}</strong> · {t(e.overdue ? "local.late" : `local.${e.rule}`)} · {" "}
        <a href={`https://github.com/${e.repo}/${e.path}`} target="_blank" rel="noreferrer">{e.repo} / {e.path}</a>
        {" "} <small>{new Date(e.time).toLocaleString()}</small>
        {!e.read && <button className="btn ghost" onClick={() => save(updateEntry(state, e, false))}>{t("local.mark")}</button>}
        <button className="btn ghost" onClick={() => save(updateEntry(state, e, true))}>{t("local.dismiss")}</button>
      </p>)}
    </fieldset>
  </details>;
}
