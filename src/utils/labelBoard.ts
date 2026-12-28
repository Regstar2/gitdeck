import type { GhIssue } from "../types/github";

export const defaults = ["backlog", "ready", "in progress", "review"];

export function readMapping(scope: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem("gitdeck.labelBoard:" + scope) || "null");
    if (Array.isArray(saved) && saved.length === defaults.length && saved.every(x => typeof x === "string")) {
      return saved;
    }
  } catch {
    // Invalid or unavailable local storage.
  }
  return defaults;
}

export function classify(issues: GhIssue[], mapping: string[]) {
  const columns = Array.from({ length: mapping.length + 1 }, (): GhIssue[] => []);
  const names = mapping.map(name => name.trim().toLowerCase());
  for (const issue of issues) {
    const labels = new Set(issue.labels?.map(label => label.name.trim().toLowerCase()));
    const index = names.findIndex(name => name !== "" && labels.has(name));
    columns[index < 0 ? mapping.length : index].push(issue);
  }
  return columns;
}
