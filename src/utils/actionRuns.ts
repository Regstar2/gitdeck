export interface RawRun {
  id: number;
  workflow_id: number;
  name?: string;
  created_at?: string;
  updated_at?: string;
  run_attempt?: number;
  status: string;
  conclusion: string | null;
}

function outcome(run: RawRun) {
  if (run.status === "in_progress") return "running";
  if (["queued", "pending", "requested", "waiting"].includes(run.status)) return "queued";
  if (run.status === "completed") {
    const value = run.conclusion;
    if (value === "success" || value === "failure" || value === "cancelled") return value;
  }
  return "other";
}

export function normalize(raw: RawRun[], from: number, until: number) {
  const latest = new Map<number, RawRun>();
  let partial = false;
  for (const item of raw) {
    if (!Number.isSafeInteger(item.id)) { partial = true; continue; }
    const old = latest.get(item.id);
    const diff = (item.run_attempt ?? 1) - (old?.run_attempt ?? 1);
    if (!old || diff > 0 || (diff === 0 && (item.updated_at ?? "") >= (old.updated_at ?? "")))
      latest.set(item.id, item);
  }
  const runs = [];
  for (const item of latest.values()) {
    const time = Date.parse(item.created_at ?? "");
    if (!Number.isFinite(time)) { partial = true; continue; }
    if (time >= from && time < until) runs.push({
      id: item.id, ...(item.run_attempt ? { attempt: item.run_attempt } : {}), workflow: item.workflow_id, name: item.name || String(item.workflow_id),
      day: new Date(time).toISOString().slice(0, 10), result: outcome(item)
    } as const);
  }
  return { runs, partial };
}

export type Run = ReturnType<typeof normalize>["runs"][number];
export type Report = {
  runs: Run[] | null;
  partial: boolean;
  state?: "none" | "disabled" | "empty" | "permission" | "unavailable" | "rateLimit" | "unknown";
};

export function summarize(runs: Run[]) {
  const counts = { success: 0, failure: 0, cancelled: 0, other: 0, queued: 0, running: 0 };
  for (const run of runs) counts[run.result]++;
  const denominator = counts.success + counts.failure;
  const rate = denominator ? Math.round(1000 * counts.success / denominator) / 10 : null;
  return { counts, denominator, rate };
}
