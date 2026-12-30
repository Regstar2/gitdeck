import { MarkdownActions } from "../MarkdownActions";
import { plain, repoLink } from "../../utils/markdownReport";
import { useEffect, useState } from "react";
import { agentScope, fetchAgents } from "../../api/github";
import { useI18n } from "../../i18n/I18nProvider";
import { summarize, type Agent, type Snapshot, type Observation } from "../../utils/agents";
import { presetRange, rangeBounds } from "../../utils/closedIssues";

const empty: Agent = { name: "", login: "", label: "", assignee: "" };
const kinds = { issue: "activity.issues", pr: "activity.prs", merged: "activity.merged",
  closed: "closed.total", assigned: "agents.assigned", commit: "activity.commits" } as const;

export function AgentMonitor({ names }: { names: string[] }) {
  const { t } = useI18n();
  const [open, toggle] = useState(false);
  return <details className="insight-card" onToggle={e => toggle(e.currentTarget.open)}>
    <summary>{t("agents.title")}</summary>
    {open && <Settings names={names} />}
  </details>;
}

function Settings({ names }: { names: string[] }) {
  const { t } = useI18n();
  const [scope, setScope] = useState("");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [draft, change] = useState(empty);
  const [index, edit] = useState(-1);
  const [error, fail] = useState(false);
  const [repos, select] = useState(names.slice(0,1));
  const [days, period] = useState(30);
  const [run, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    agentScope(controller.signal).then(({ key }) => {
      if (controller.signal.aborted) return;
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(saved) || saved.some(a => !a || Object.keys(empty).some(k => typeof a[k] !== "string"))) throw Error();
      setAgents(saved);
      setScope(key);
    }).catch(() => fail(true));
    return () => controller.abort();
  }, []);
  function reset() { edit(-1); change(empty); }
  function save(list: Agent[]) {
    try {
      localStorage.setItem(scope, JSON.stringify(list));
      setAgents(list);
      reset();
      fail(false);
    } catch { fail(true); }
  }
  if (!scope) return <p>{t(error ? "analytics.unsupported" : "common.loading")}</p>;
  return <>
    <p>{t("agents.info")}</p>
    {agents.map((a,i) => <div key={i}>
      <button className="btn ghost" onClick={() => { edit(i); change(a); }}>{a.name} · {a.login} ✎</button>
      <button className="btn ghost" onClick={() => save(agents.filter((_,j) => j !== i))}>{t("common.remove")}</button>
    </div>)}
    <form onSubmit={e => {
      e.preventDefault();
      const next = { name: draft.name.trim(), login: draft.login.trim(), label: draft.label.trim(), assignee: draft.assignee.trim() };
      save(index < 0 ? [...agents,next] : agents.map((a,i) => i === index ? next : a));
    }}>
      {(["name","login","label","assignee"] as const).map(field => <label key={field}>
        {field === "name" ? t("common.name") : field === "label" ? t("sidebar.labels") :
          field === "login" ? "GitHub login / #ID" : t("agents.assignee")}
        <input value={draft[field]} maxLength={80} onChange={e => change({...draft, [field]: e.target.value})}/>
      </label>)}
      <button className="btn" disabled={!draft.name.trim() || !draft.login.trim()}>{t("sync.save")}</button>
      {index >= 0 && <button type="button" className="btn ghost" onClick={reset}>{t("common.cancel")}</button>}
    </form>
    {error && <p role="alert">{t("agents.error")}</p>}
    {!!agents.length && <>
      <label>{t("stats.repositories")} (1–5)
        <select multiple value={repos} onChange={e => { select(Array.from(e.target.selectedOptions, o => o.value)); refresh(0); }}>
          {names.map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      <select aria-label={t("closed.lastDays",{days})} value={days} onChange={e => { period(+e.target.value); refresh(0); }}>
        {[7,30,90].map(d => <option key={d} value={d}>{t("closed.lastDays",{days:d})}</option>)}
      </select>
      <button className="btn" disabled={!repos.length || repos.length > 5} onClick={() => refresh(run+1)}>{t("common.refresh")}</button>
      {!!run && <Report key={run} repos={repos} days={days} scope={scope} agents={agents}/>}
    </>}
  </>;
}

function Report({ repos, days, scope, agents }: { repos: string[]; days: number; scope: string; agents: Agent[] }) {
  const { t } = useI18n();
  const [range] = useState(() => presetRange(days));
  const { from, until } = rangeBounds(range)!;
  const [data, update] = useState<Record<string,Snapshot>>({});
  const [done, finish] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      for (const repo of repos) {
        const response = await fetchAgents(repo,days,range.end,signal).catch(() => null);
        if (signal.aborted) return;
        if (!response || response.key !== scope) break;
        update(prev => ({ ...prev, [repo]: response.data }));
        if (response.data.limited) break;
      }
      finish(true);
    }
    void load();
    return () => controller.abort();
  }, [repos,days,range,scope]);
  return <>
    <p>{range.start} – {range.end} UTC · {t("agents.snapshot")} {!done && t("common.loading")}</p>
    {agents.map((agent,i) => {
      const groups = repos.map(repo => ({ repo, ...summarize(agent,data[repo]?.rows ?? [],from,until) }));
      return <section key={i}>
        <strong>{agent.name} · {t("agents.actions")} {groups.reduce((n,g) => n+g.actions.length,0)}</strong>
        {done && groups.some(g => data[g.repo]) && <MarkdownActions build={timestamp => [
          "## " + t("agents.title") + " · " + plain(agent.name),
          "", range.start + " – " + range.end + " UTC · " + t("report.generated") + " " + timestamp,
          "", t("agents.snapshot"), "",
          ...groups.map(({repo,actions,tasks}) => {
            const source = data[repo];
            return "- " + repoLink(repo) + " · " + (!source ? t("common.unavailable") :
              source.fetched + (source.partial || source.limited ? " · " + t("sync.partial") : "") +
              " · " + t("agents.actions") + " " + actions.length + " · " + t("agents.tasks") + " " + tasks.length);
          }).sort()
        ].join("\n")} />}
        {groups.map(({repo,actions,tasks,latest}) => {
          const snapshot = data[repo];
          if (!snapshot) return <p key={repo}>{repo} · {t(done ? "sync.unknown" : "common.loading")}</p>;
          const link = (r: Observation) => <a href={"https://github.com/"+repo+"/"+r.ref} target="_blank" rel="noreferrer">
            {r.ref} · {r.actor?.login ?? t("sync.unknown")}</a>;
          return <details key={repo}>
            <summary>{repo} · {snapshot.fetched} · {(snapshot.partial || snapshot.limited) && t("sync.partial")}
              {" · "}{t("agents.actions")} {actions.length} · {actions[0]?.at ?? "—"} · {t("agents.tasks")} {tasks.length}</summary>
            {latest && <p>PR · {link(latest)} · {latest.state === "review" ? t("agents.review") : latest.state} · {latest.updated}
              {" · "}CI {latest.check ?? t("sync.unknown")}</p>}
            <h4>{t("agents.actions")}</h4>
            {actions.map((r,j) => <div key={j}>{r.at} · {t(kinds[r.kind])} · {link(r)}</div>)}
            <h4>{t("agents.tasks")}</h4>
            {tasks.map(r => <div key={r.ref}>{link(r)} · {r.state === "review" ? t("agents.review") : r.state}
              {" · "}{r.owners?.join(", ")} {r.labels?.join(", ")}</div>)}
          </details>;
        })}
      </section>;
    })}
  </>;
}