import type { IssueFilters, PullRequestFilters, RepoFilters } from "./dashboard";
import type { Metric } from "../components/views/useRanking";
import { kinds } from "./reactions";

export const analyticsDefaults = {
  metric: "stars" as Metric, ascending: false, selected: [] as string[],
  runsRepo: "", activityRepo: "", reactionRepo: "",
  runsDays: 30, activityDays: 30, reactionDays: 30, releaseDays: 30, downloadDays: 30,
  reactionKind: "", releaseKind: "all",
};
export const closedDefaults = { period: "30", custom: { start: "", end: "" } };
export type Options = typeof analyticsDefaults & typeof closedDefaults;
type RepoState = { filters: RepoFilters; only: boolean; sort: string };
type Topics = { topics: Set<string>; grouped: boolean };
export type View =
  | { tab: "issues"; filters: IssueFilters; sort: string }
  | { tab: "prs"; filters: PullRequestFilters; sort: string }
  | ({ tab: "repos" } & RepoState & Topics)
  | ({ tab: "overview" } & RepoState & typeof closedDefaults)
  | ({ tab: "insights" } & RepoState & Topics & typeof analyticsDefaults);

export function viewKey(provider: string, config: string, id: string, login: string, tab: View["tab"]) {
  return provider && config && id && login.trim() ?
    "gitdeck.views." + JSON.stringify([provider, config, id, login, tab]) : "";
}

export function encode(view: View) {
  return JSON.stringify(view, (_, value) => value instanceof Set ? [...value].sort() : value);
}

const enums: Record<string, readonly string[]> = {
  visibility: ["all","public","private"], boardMode: ["include","exclude"], authorMode: ["include","exclude"],
  metric: ["stars","forks","subscribers","downloads","views","clones","releases","commits","runs","reactions"],
  period: ["7","30","90","custom"], releaseKind: ["all","stable","pre"], reactionKind: ["", ...kinds],
};
const common = ["updated_desc","updated_asc","created_desc","created_asc","comments_desc","repo_asc"];
const repoSorts = ["stars_desc","stars_asc","forks_desc","forks_asc","issues_desc","issues_asc",
  "health_desc","health_asc","pushed_desc","updated_desc","name_asc"];
const presets = ["","assigned-me","authored-me","stale","today","week"];

function validDate(value: string) {
  if (!value) return true;
  const date = new Date(value);
  return value.length === 10 && Number.isFinite(+date) && date.toISOString().slice(0,10) === value;
}

// Rebuild only the keys and collection types defined by the active view.
function restore(shape: unknown, value: unknown, field: string): unknown {
  if (shape instanceof Set || Array.isArray(shape)) {
    if (!Array.isArray(value) || !value.every(v => typeof v === "string" && v.trim()) ||
        new Set(value).size !== value.length) throw Error(field);
    if (shape instanceof Set) return new Set(value);
    if (value.length > 4) throw Error(field);
    return value;
  }
  if (shape && typeof shape === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.keys(shape).length !== Object.keys(value).length) throw Error(field);
    return Object.fromEntries(Object.entries(shape).map(([k,v]) =>
      [k, restore(v, (value as Record<string, unknown>)[k], k)]));
  }
  if (typeof value !== typeof shape) throw Error(field);
  if (typeof value === "number" && !([7,30,90].includes(value) ||
    (value === 365 && ["downloadDays","releaseDays"].includes(field)))) throw Error(field);
  if (typeof value === "string" && ((enums[field] && !enums[field].includes(value)) ||
      (["cf","ct","uf","ut","start","end"].includes(field) && !validDate(value)))) throw Error(field);
  return value;
}

export function decode(shape: View, raw: unknown): View {
  const view = restore(shape, raw, "") as View;
  if (view.tab !== shape.tab) throw Error("tab");
  if (view.tab === "issues" || view.tab === "prs") {
    const issue = view.tab === "issues";
    const sorts = issue ? ["comments_asc"] : ["review_pending","size_desc","size_asc","files_desc"];
    const choices = issue ? ["no-assignee"] : ["draft","ready","awaiting-review","approved","changes-requested"];
    const { cf, ct, uf, ut } = view.filters.dates;
    if (![...common,...sorts].includes(view.sort) || ![...presets,...choices].includes(view.filters.preset)
      || (ct && cf > ct) || (ut && uf > ut)) throw Error("filters");
  } else if (!repoSorts.includes(view.sort)) throw Error("sort");
  if (view.tab === "overview" && view.period === "custom" &&
      (!view.custom.start || view.custom.start > view.custom.end)) throw Error("range");
  return view;
}

export type Entry = { name: string; view: View };
export function readViews(key: string, shape: View, storage: Pick<Storage,"getItem"> = localStorage): Entry[] {
  if (!key) throw Error("scope");
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const data = JSON.parse(raw);
  if (data.version !== 1 || !Array.isArray(data.entries)) throw Error("version");
  const names = new Set<string>();
  return data.entries.map(({ name, view }: Entry) => {
    if (typeof name !== "string" || !name.trim() || name !== name.trim() || name.length > 80 ||
        names.has(name.toLowerCase())) throw Error("name");
    names.add(name.toLowerCase());
    return { name, view: decode(shape, view) };
  });
}

export function saveViews(key: string, entries: Entry[], shape: View, storage: Pick<Storage,"setItem"> = localStorage) {
  const raw = JSON.stringify({ version: 1, entries }, (_, v) => v instanceof Set ? [...v].sort() : v);
  readViews(key, shape, { getItem: () => raw });
  storage.setItem(key, raw);
}

export function unavailable(view: View, options: Record<string, Iterable<string>>) {
  const fields: Record<string, unknown> = { ...view.filters };
  if ("topics" in view) fields.topics = view.topics;
  if (view.tab === "insights") fields.repos = [...view.selected, view.runsRepo, view.activityRepo, view.reactionRepo];
  return Object.entries(options).flatMap(([key, choices]) => {
    const allowed = new Set(choices);
    const value = fields[key];
    const items = value instanceof Set || Array.isArray(value) ? [...value] : [value];
    return items.filter(v => v && !allowed.has(v)).map(v => key + ": " + v);
  });
}
