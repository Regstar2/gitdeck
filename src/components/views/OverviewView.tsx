import { fetchForSession } from "../../api/github";
import { ClosedIssuesView } from "./ClosedIssuesView";
import { useEffect, useState, type ReactNode } from "react";
import { fetchCIHealth } from "../../api/github";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo } from "../../types/github";
import type { Group } from "../../utils/milestones";
import type { summarize } from "../../utils/overview";

interface Props {
  renderPin?: (repo: GhRepo) => ReactNode;
  account: string;
  summary: ReturnType<typeof summarize>;
  visible: GhRepo[];
  refresh: number;
  children: ReactNode;
  open: (repo: GhRepo, target: "overview" | "issues" | "prs" | "milestones" | "actions") => void;
}

export function OverviewView({ renderPin, account, summary, visible, refresh, children, open }: Props) {
  const { t, language } = useI18n();
  const [enabled, setEnabled] = useState(false);
  const [ci, setCi] = useState<Map<string, string>>();
  const [groups, setGroups] = useState<Map<string, Group>>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    setCi(undefined);
    setGroups(undefined);
    fetchCIHealth(refresh > 0, signal).then(data => {
      if (!signal.aborted) setCi(new Map(data.repos.map(r =>
        [r.repo, r.lastRun?.conclusion || r.lastRun?.status || ""])));
    }).catch(() => { if (!signal.aborted) setCi(new Map()); });
    fetchForSession(`/api/milestones?account=${encodeURIComponent(account)}&fresh=${Number(refresh > 0)}`, { signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data: { groups: Group[] } = await response.json();
        if (!signal.aborted) setGroups(new Map(data.groups.map(g => [g.repo, g])));
      }).catch(() => { if (!signal.aborted) setGroups(new Map()); });
    return () => controller.abort();
  }, [enabled, account, refresh]);

  const unknown = t("common.unavailable");
  const loading = t("common.loading");
  const date = (time: number | null) => time != null && Number.isFinite(time)
    ? new Date(time).toLocaleString(language) : unknown;
  const total = ({ count, partial }: typeof summary.issues) =>
    count == null ? unknown : partial ? `${count}+ (${t("overview.partial")})` : count;

  return <>
    <section className="stats">
      {[
        [t("stats.repositories"), summary.rows.length],
        [t("stats.openIssues"), total(summary.issues)],
        [t("stats.openPrs"), total(summary.prs)],
        [t("overview.push"), date(summary.lastPush)],
      ].map(([label, value]) => <div key={label} className="stat">
        <div className="k">{label}</div><div className="v">{value}</div>
        <div className="sub">{t("overview.scope")}</div>
      </div>)}
    </section>
    {children}
    {visible.length > 0 && !enabled && <button className="btn ghost" onClick={() => setEnabled(true)}>{t("overview.load")}</button>}
    <ClosedIssuesView account={account} refresh={refresh} names={summary.rows.map(repo => repo.nameWithOwner)}
      visible={visible.map(repo => repo.nameWithOwner)} />
    {!visible.length ? <p>{t("overview.empty")}</p> : <>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", textAlign: "left", borderSpacing: "10px 6px" }}>
          <thead><tr>
            <th>{t("stats.repositories")}</th><th>{t("language.label")}</th>
            <th>{t("stats.openIssues")}</th><th>{t("stats.openPrs")}</th><th>{t("overview.push")}</th>
            {enabled && <><th>{t("tabs.ci")}</th><th>{t("ms.title")}</th></>}
          </tr></thead>
          <tbody>{visible.map(repo => {
            const name = repo.nameWithOwner;
            const group = groups?.get(name);
            return <tr key={name}>
              <td><button className="btn ghost" onClick={() => open(repo, "overview")}>{name}</button>
                {renderPin?.(repo)}
                <small>{repo.visibility || unknown}</small></td>
              <td>{repo.primaryLanguage?.name || "—"}</td>
              <td><button className="btn ghost" onClick={() => open(repo, "issues")}>{repo.openIssueCount ?? unknown}</button></td>
              <td><button className="btn ghost" onClick={() => open(repo, "prs")}>{repo.openPrCount ?? unknown}</button></td>
              <td>{date(Date.parse(repo.pushedAt))}</td>
              {enabled && <>
                <td><button className="btn ghost" onClick={() => open(repo, "actions")}>{ci ? ci.get(name) || unknown : loading}</button></td>
                <td><button className="btn ghost" onClick={() => open(repo, "milestones")}>
                  {!groups ? loading : !group || group.unavailable ? unknown : group.items.length}
                </button></td>
              </>}
            </tr>;
          })}</tbody>
        </table>
      </div>
    </>}
  </>;
}
