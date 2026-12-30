import { useChoice } from "../SavedViews";
import { useEffect, useState } from "react";
import { fetchActivity } from "../../api/github";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo } from "../../types/github";
import { counts, type Activity } from "../../utils/activity";
import { presetRange, utcDay } from "../../utils/closedIssues";

const labels = ["activity.commits", "activity.issues", "closed.total", "activity.prs",
  "activity.merged", "activity.closed"] as const;

export function ActivityDetails({ rows }: { rows: GhRepo[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [repo, setRepo] = useChoice("activityRepo", "");
  const [days, setDays] = useChoice("activityDays", 30);

  const names = rows.map(r => r.nameWithOwner);
  const selection = JSON.stringify(repo ? [repo] : names);
  return <details className="insight-card" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t("activity.title")}</summary>

    <label>{t("stats.repositories")} <select value={repo} onChange={e => setRepo(e.target.value)}>
      <option value="">{t("ms.all")}</option>
      {names.map(name => <option key={name}>{name}</option>)}
    </select></label>{" "}
    <select aria-label={t("closed.lastDays", { days })} value={days} onChange={e => setDays(Number(e.target.value))}>
      {[7, 30, 90].map(d => <option value={d} key={d}>{t("closed.lastDays", { days: d })}</option>)}
    </select>{" "}
    {open && <Breakdown key={selection + days} selection={selection} days={days}  />}
  </details>;
}

function Breakdown({ selection, days }: { selection: string; days: number }) {
  const { t } = useI18n();
  const [range] = useState(() => presetRange(days));
  const [data, setData] = useState<Record<string, Activity>>({});
  const names: string[] = JSON.parse(selection);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const end = range.end;
      for (const name of JSON.parse(selection) as string[]) {
        const response = await fetchActivity(name, days, end, signal).catch(() => null);
        if (signal.aborted) return;
        const results = response?.data ?? { commits: null, tickets: null, limited: false, branch: null };
        setData(previous => ({ ...previous, [name]: results }));
        if (results.limited) return;
      }
    }
    void load();
    return () => controller.abort();
  }, [selection, days, range]);

  const groups = Object.values(data);
  const complete = groups.filter(g => g.commits && g.tickets).length;
  const header = labels.map(k => <th key={k}>{t(k)}</th>);
  const cells = (items: Activity[], day?: string, url?: string) =>
    counts(items, day).map((value, i) => <td key={i}>{url ?
      <a href={url + (i === 0 ? "/commits" : i < 3 ? "/issues" : "/pulls")} target="_blank" rel="noreferrer">
        {value ?? "—"}</a> : value ?? "—"}</td>);
  return <>
    <p><b>{range.start} – {range.end} UTC</b> · {t("activity.info")} {t("closed.definition")}</p>
    <p role="status">{t("closed.coverage", { complete, total: names.length })}{" "}
      {complete < names.length && t("downloads.partial")}{" "}
      {groups.some(g => g.limited) ? t("closed.rateLimit") : groups.length < names.length && t("common.loading")}</p>
    <div style={{ overflowX: "auto" }}>
      <table>
        <thead><tr><th>{t("stats.repositories")}</th>{header}</tr></thead>
        <tbody>{names.map(name => <tr key={name}>
          <th scope="row">{name} · {data[name]?.branch ?? "—"}</th>
          {cells(data[name] ? [data[name]] : [], undefined, "https://github.com/" + name)}
        </tr>)}</tbody>
        <tfoot><tr><th>{t("common.all")}</th>{cells(groups)}</tr></tfoot>
      </table>
    </div>
    <details><summary>UTC · {range.start} – {range.end}</summary>
      <div style={{ overflow: "auto", maxHeight: 420 }}>
        <table><thead><tr><th>UTC</th>{header}</tr></thead>
          <tbody>{Array.from({ length: days }, (_, i) => {
            const day = utcDay(new Date(Date.parse(range.end) - i * 86400000));
            return <tr key={day}><th scope="row">{day}</th>{cells(groups, day)}</tr>;
          })}</tbody>
        </table>
      </div>
    </details>
  </>;
}
