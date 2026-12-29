import { fetchForSession } from "../../api/github";
import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import { selectMilestones, type Group } from "../../utils/milestones";

import { MilestoneCalendar } from "./MilestoneCalendar";

const utcDay = () => new Date().toISOString().slice(0, 10);

interface Props {
  account: string;
  refresh: number;
  scope: Set<string>;
  onIssues: (repo: string, number: number) => void;
  onRepo: (repo: string) => void;
}

export function MilestonesView({ account, refresh, scope, onIssues, onRepo }: Props) {
  const { t } = useI18n();
  const [calendar, setCalendar] = useState(false);
  const [month, setMonth] = useState(() => utcDay().slice(0, 7));
  const [groups, setGroups] = useState<Group[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [due, setDue] = useState("");
  const [repo, setRepo] = useState("");
  const [sort, setSort] = useState("date");
  const [today, setToday] = useState(utcDay);

  useEffect(() => {
    const timer = setInterval(() => setToday(utcDay()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setGroups(undefined);
    fetchForSession(`/api/milestones?account=${encodeURIComponent(account)}&fresh=${refresh ? 1 : 0}`, { signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!signal.aborted) setGroups(data.groups);
      })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [account, refresh]);

  if (failed) return <p role="alert">{t("ms.failed")}</p>;
  if (!groups) return <p role="status">{t("common.loadingEllipsis")}</p>;
  const names = groups.map(g => g.repo).filter(name => scope.has(name)).sort();
  const selected = scope.has(repo) ? repo : "";
  const visible = selected ? new Set([selected]) : scope;
  const errors = groups.filter(g => g.unavailable && visible.has(g.repo));
  const rows = selectMilestones(groups, visible, query, due, sort, today);
  return <section>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBlock: 16 }}>
      <button className="btn ghost" aria-pressed={!calendar} onClick={() => setCalendar(false)}>{t("ms.list")}</button>
      <button className="btn ghost" aria-pressed={calendar} onClick={() => setCalendar(true)}>{t("ms.calendar")}</button>
      <input type="search" aria-label={t("ms.search")} placeholder={t("ms.search")} value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label={t("ms.all")} value={selected} onChange={e => setRepo(e.target.value)}>
        <option value="">{t("ms.all")}</option>
        {names.map(name => <option key={name}>{name}</option>)}
      </select>
      <select aria-label={t("ms.dates")} value={due} onChange={e => setDue(e.target.value)}>
        <option value="">{t("ms.dates")}</option>
        {(["overdue", "today", "future", "undated"] as const).map(key =>
          <option key={key} value={key}>{t(`ms.${key}`)}</option>)}
      </select>
      <select aria-label={t("ms.sort")} value={sort} onChange={e => setSort(e.target.value)}>
        <option value="date">{t("ms.date")}</option>
        <option value="asc">{t("ms.progress")} ↑</option>
        <option value="desc">{t("ms.progress")} ↓</option>
      </select>
    </div>
    {errors.length > 0 && <p role="alert">{t("ms.partial")} {errors.map(g => g.repo).join(", ")}</p>}
    {calendar ? <MilestoneCalendar {...{ rows, today, month, setMonth }} /> : <>
    {!rows.length && !errors.length && <p>{t("ms.none")}</p>}
    {rows.map(row => <article className="stat" key={row.repo + "#" + row.number} style={{ marginBottom: 10, overflowWrap: "anywhere" }}>
      <button className="btn ghost" onClick={() => onRepo(row.repo)}>{row.repo}</button>{" "}
      <a href={row.html_url} target="_blank" rel="noreferrer">{row.title} #{row.number}</a>
      {row.description && <p>{row.description}</p>}
      <div>
        <strong>{t(`ms.${row.status}`)}</strong> {row.day && row.day + " UTC"} ·{" "}
        {row.ratio === null ? t("ms.empty") : <>
          <progress aria-label={t("ms.progress")} value={row.ratio} max={1} /> {Math.floor(row.ratio * 100)}%
          {" · "}{t("ms.closed")} {row.closed_issues} · <button className="btn ghost" onClick={() => onIssues(row.repo, row.number)}>
            {t("ms.remaining")} {row.open_issues}
          </button>
        </>}
      </div>
    </article>)}
    </>}
  </section>;
}
