export type Agent = { name: string; login: string; label: string; assignee: string };
export type Actor = { login?: string; id?: number } | null;
export type Observation = {
  kind: "issue" | "pr" | "commit" | "closed" | "assigned" | "merged";
  ref: string; at: string; actor?: Actor; state?: string;
  labels?: string[]; owners?: string[]; check?: string; updated?: string;
};
export type Snapshot = { rows: Observation[]; partial: boolean; fetched: string; limited: boolean };

export function agentKey(scope: string, account: string) {
  return JSON.stringify(["gitdeck.agents", scope, account]);
}

function matches(value: string, actor?: Actor) {
  const key = value.trim().toLowerCase();
  return !!key && (key.startsWith("#") ? !!actor?.id && key === "#" + actor.id :
    actor?.login?.toLowerCase() === key);
}

export function summarize(agent: Agent, rows: Observation[], from: number, until: number) {
  const seen = new Set<string>();
  const actions: Observation[] = [], tasks: Observation[] = [], prs: Observation[] = [];
  for (const row of rows) {
    const time = Date.parse(row.at);
    const key = JSON.stringify([row.kind, row.ref, row.at]);
    if (seen.has(key)) continue;
    seen.add(key);
    const authored = matches(agent.login, row.actor);
    const associated = row.owners?.some(login => matches(agent.assignee || agent.login, { login })) ||
      (!!agent.label && row.labels?.some(label => label.toLowerCase() === agent.label.toLowerCase()));
    if (authored && time >= from && time < until) actions.push(row);
    if ((authored || associated) && (row.kind === "issue" || row.kind === "pr")) {
      if (row.state === "open" || row.state === "review" || row.state === "draft") tasks.push(row);
      const updated = Date.parse(row.updated ?? row.at);
      if (row.kind === "pr" && (associated || authored) && updated >= from && updated < until) prs.push(row);
    }
  }
  actions.sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
  prs.sort((a,b) => Date.parse(b.updated ?? b.at) - Date.parse(a.updated ?? a.at));
  return { actions, tasks, latest: prs[0] };
}