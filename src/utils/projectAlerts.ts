export const rules = ["issues", "prs", "milestones", "actions", "releases", "security"] as const;
export type Rule = typeof rules[number];
export type Sample = { path: string; version: string; active: boolean };
type Entry = { repo: string; rule: Rule; path: string; time: number; read: boolean; overdue: boolean };
export interface State {
  repos: string[];
  enabled: Rule[];
  days: number;
  previous: Record<string, { time: number; versions: Record<string, string> }>;
  entries: Entry[];
}

export function empty(): State {
  return { repos: [], enabled: [], days: 7, previous: {}, entries: [] };
}

export function configure(state: State, patch: Partial<Pick<State, "repos" | "enabled" | "days">>): State {
  const next = { ...state, ...patch };
  const keep = (repo: string, rule: Rule) => next.repos.includes(repo) && next.enabled.includes(rule);
  next.entries = state.entries.filter(e => keep(e.repo, e.rule));
  next.previous = Object.fromEntries(Object.entries(state.previous).filter(([key]) => {
    const [repo, rule] = JSON.parse(key);
    return keep(repo, rule) && (rule !== "milestones" || next.days === state.days);
  }));
  return next;
}

export function milestone(number: number, due: string | null, days: number, now: number): Sample {
  const left = due ? Math.floor(Date.parse(due) / 86400000) - Math.floor(now / 86400000) : Infinity;
  const phase = left < 0 ? "late" : left <= days ? "soon" : "later";
  return { path: "milestone/" + number, version: phase + ":" + due, active: phase !== "later" };
}

// Only complete, fresh observations replace a baseline. Dismissal leaves it intact.
export function observe(state: State, repo: string, rule: Rule, rows: Sample[] | null, time: number): State {
  if (!rows || !state.enabled.includes(rule) || !state.repos.includes(repo)) return state;
  const key = JSON.stringify([repo, rule]);
  const prior = state.previous[key];
  if (prior && prior.time >= time) return state;
  const versions = Object.fromEntries(rows.map(row => [row.path, row.version]));
  if (Object.keys(versions).length !== rows.length) return state;
  const entries = [...state.entries];
  for (const row of rows) {
    if (!prior || !row.active || prior.versions[row.path] === row.version) continue;
    const index = entries.findIndex(e => e.repo === repo && e.path === row.path);
    if (index >= 0) entries.splice(index, 1);
    entries.unshift({ repo, rule, path: row.path, time, read: false, overdue: row.version.startsWith("late:") });
  }
  return { ...state, entries: entries.slice(0, 200), previous: { ...state.previous, [key]: { time, versions } } };
}

export function alertKey(scope: string) {
  return "gitdeck.alerts.v1." + scope;
}

export function updateEntry(state: State, entry: Entry, dismiss: boolean): State {
  return { ...state, entries: dismiss ? state.entries.filter(item => item !== entry)
    : state.entries.map(item => item === entry ? { ...item, read: true } : item) };
}
