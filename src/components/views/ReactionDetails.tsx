import { useChoice } from "../SavedViews";
import { useEffect, useState } from "react";
import { fetchReactions } from "../../api/github";
import { useI18n } from "../../i18n/I18nProvider";
import type { GhRepo } from "../../types/github";
import { emoji, keys, kinds, sum, type Counts, type Result } from "../../utils/reactions";

const labels = {
  issues: "tabs.issues", pulls: "tabs.pullRequests", comments: "reaction.comments",
  reviews: "reaction.reviews", releases: "repoDetails.releases",
} as const;

export function ReactionDetails({ rows }: { rows: GhRepo[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [repo, setRepo] = useChoice("reactionRepo", "");
  const [days, setDays] = useChoice("reactionDays", 30);
  const [kind, setKind] = useChoice("reactionKind", "");
  const names = rows.map(r => r.nameWithOwner);
  const selection = JSON.stringify(repo ? [repo] : names.slice(0, 10));
  return <details className="insight-card" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t("reaction.title")}</summary>
    <p>{t("reaction.scope")}</p>
    <label>{t("stats.repositories")} <select value={repo} onChange={e => setRepo(e.target.value)}>
      <option value="">{t("ms.all")}</option>
      {names.map(name => <option key={name}>{name}</option>)}
    </select></label>{" "}
    <select aria-label={t("closed.lastDays", { days })} value={days} onChange={e => setDays(Number(e.target.value))}>
      {[7, 30, 90].map(d => <option value={d} key={d}>{t("closed.lastDays", { days: d })}</option>)}
    </select>{" "}
    <select aria-label={t("reaction.title")} value={kind} onChange={e => setKind(e.target.value)}>
      <option value="">{t("common.all")}</option>
      {kinds.map(k => <option value={k} key={k}>{t(labels[k])}</option>)}
    </select>
    {!repo && names.length > 10 && <p>{t("overview.partial")} · 10/{names.length}</p>}
    {open && <Breakdown key={selection + days} selection={selection} days={days} kind={kind} />}
  </details>;
}

function Breakdown({ selection, days, kind }: { selection: string; days: number; kind: string }) {
  const { t, language } = useI18n();
  const [data, setData] = useState<Record<string, Result[]>>({});
  const names: string[] = JSON.parse(selection);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const end = Date.now();
      for (const name of JSON.parse(selection) as string[]) {
        const response = await fetchReactions(name, days, end, signal).catch(() => null);
        if (signal.aborted) return;
        const results = response?.results ?? kinds.map(kind => ({ kind, counts: null, partial: true, denied: false }));
        setData(previous => ({ ...previous, [name]: results }));
      }
    }
    void load();
    return () => controller.abort();
  }, [selection, days]);

  function display(counts: Counts | null) {
    if (!counts) return "—";
    return <><b>{counts.reduce((a, b) => a + b).toLocaleString(language)}</b>{" "}
      {keys.map((key, i) => counts[i] > 0 && <span key={key}>{emoji[key]} {counts[i].toLocaleString(language)} </span>)}</>;
  }
  const groups = names.map(name => ({
    name, list: data[name]?.filter(row => !kind || row.kind === kind) ?? [],
  }));
  const all = groups.flatMap(group => group.list);
  return <>
    <p>Σ {display(sum(all.map(row => row.counts)))}
      {all.some(row => row.partial) && " · " + t("overview.partial")}
      {Object.keys(data).length < names.length && " · " + t("common.loadingEllipsis")}</p>
    <div className="repo-detail-traffic-grid">
      {groups.map(({ name, list }) => <section key={name} className="repo-detail-traffic-card">
        <b>{name}</b> · {display(sum(list.map(row => row.counts)))}
        {list.map(row => <div key={row.kind}>
          <a target="_blank" rel="noreferrer" href={`https://github.com/${name}/${row.kind === "reviews" ? "pulls" : row.kind === "comments" ? "issues" : row.kind}`}>
            {t(labels[row.kind])}</a> · {display(row.counts)}
          {row.partial && " · " + t(row.denied ? "metrics.denied" : "overview.partial")}
        </div>)}
      </section>)}
    </div>
  </>;
}
