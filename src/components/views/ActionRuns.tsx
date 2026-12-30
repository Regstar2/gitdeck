import { useChoice } from "../SavedViews";
import { useEffect, useState } from "react";
import { fetchActionRuns } from "../../api/github";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo } from "../../types/github";
import { summarize, type Run, type Report } from "../../utils/actionRuns";
import { presetRange, utcDay } from "../../utils/closedIssues";

const labels = ["ci.runs", "runs.success", "runs.failure", "runs.cancelled", "runs.other",
  "runs.queued", "runs.running", "ci.successRate"] as const;

export function ActionRuns({ rows }: { rows: GhRepo[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [repo, setRepo] = useChoice("runsRepo", "");
  const [days, setDays] = useChoice("runsDays", 30);

  const names = rows.map(r => r.nameWithOwner);
  const selection = JSON.stringify(repo ? [repo] : names);
  return <details className="insight-card" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>GitHub Actions · {t("ci.runs")}</summary>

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
  const [data, setData] = useState<Record<string, Report>>({});
  const names: string[] = JSON.parse(selection);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const end = range.end;
      for (const name of JSON.parse(selection) as string[]) {
        const response = await fetchActionRuns(name, days, end, signal).catch(() => null);
        if (signal.aborted) return;
        const results: Report = response?.data ?? { runs: null, partial: true, state: "unavailable" };
        setData(previous => ({ ...previous, [name]: results }));
        if (results.state === "rateLimit") return;
      }
    }
    void load();
    return () => controller.abort();
  }, [selection, days, range]);

  const groups = Object.values(data);
  const complete = groups.filter(g => !g.partial).length;
  const all = groups.some(g => g.runs) ? groups.flatMap(g => g.runs ?? []) : null;
  const daily = new Map<string, Run[]>();
  for (const run of all ?? []) {
    if (!daily.has(run.day)) daily.set(run.day, []);
    daily.get(run.day)!.push(run);
  }
  const header = labels.map(k => <th key={k}>{t(k)}</th>);
  function cells(items: Run[] | null) {
    if (!items) return <td colSpan={labels.length}>—</td>;
    const { counts, denominator, rate } = summarize(items);
    return <><td>{items.length}</td>
      {Object.entries(counts).map(([key, n]) => <td key={key}>{n}</td>)}
      <td>{rate === null ? "—" : rate + "%"} ({counts.success}/{denominator})</td></>;
  }
  return <>
    <p>{range.start} – {range.end} UTC · {t("runs.info")}</p>
    <p role="status">{t("closed.coverage", { complete, total: names.length })}{" "}
      {complete < names.length && t("downloads.partial")}{" "}
      {groups.some(g => g.state === "rateLimit") ? t("closed.rateLimit") : groups.length < names.length && t("common.loading")}</p>
    <div style={{ overflowX: "auto" }}>
      <table>
        <thead><tr><th>{t("stats.repositories")}</th>{header}</tr></thead>
        <tbody>{names.map(name => {
          const report = data[name];
          return <tr key={name}><th scope="row">{name}{" "}
            {report?.state && t(`runs.${report.state}`)}
            {report?.partial && " *"}
          </th>{cells(report?.runs ?? null)}</tr>;
        })}</tbody>
        <tfoot><tr><th>{t("common.all")}</th>{cells(all)}</tr></tfoot>
      </table>
    </div>
    {names.map(name => data[name]?.runs?.length ?
      <details key={name}><summary>{name} · GitHub Actions</summary>
        <Workflows name={name} runs={data[name].runs!} header={header} cells={cells} />
      </details> : null)}
    <details><summary>UTC · {range.start} – {range.end}</summary>
      <div style={{ overflow: "auto", maxHeight: 420 }}>
        <table><thead><tr><th>UTC</th>{header}</tr></thead>
          <tbody>{Array.from({ length: days }, (_, i) => {
            const day = utcDay(new Date(Date.parse(range.end) - i * 86400000));
            return <tr key={day}><th scope="row">{day}</th>{cells(all ? daily.get(day) ?? [] : null)}</tr>;
          })}</tbody>
        </table>
      </div>
    </details>
  </>;
}

function Workflows({ name, runs, header, cells }: {
  name: string; runs: Run[]; header: React.ReactNode; cells: (items: Run[]) => React.ReactNode;
}) {
  const { t } = useI18n();
  const workflows = new Map<number, Run[]>();
  for (const run of runs) {
    if (!workflows.has(run.workflow)) workflows.set(run.workflow, []);
    workflows.get(run.workflow)!.push(run);
  }
  return <div style={{ overflow: "auto", maxHeight: 420 }}>
    <table><thead><tr><th>Workflow</th>{header}</tr></thead>
      <tbody>{Array.from(workflows, ([id, items]) => <tr key={id}>
        <th><details><summary>{items[0].name} #{id}</summary>
          {items.map(run => <div key={run.id}><a target="_blank" rel="noreferrer"
            href={`https://github.com/${name}/actions/runs/${run.id}`}>
            {run.day} #{run.id} · {t(`runs.${run.result}`)}
          </a></div>)}
        </details></th>{cells(items)}</tr>)}</tbody>
    </table>
  </div>;
}
