export type Observation = { value: number | null; partial?: boolean };
export function measured(value?: number | null) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function rank<T extends Observation & { name: string }>(rows: T[], ascending: boolean) {
  function group(r: T) {
    return measured(r.value) === null ? 2 : r.partial ? 1 : 0;
  }
  return [...rows].sort((a, b) => group(a) - group(b) ||
    (!group(a) && !group(b) ? (a.value! - b.value!) * (ascending ? 1 : -1) : 0) ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

type Sample = Observation & { unit: string; window: string };
export function difference(first?: Sample, last?: Sample) {
  if (!first || !last || first.partial || last.partial || first.unit !== last.unit ||
    first.window !== last.window || measured(first.value) === null || measured(last.value) === null) return null;
  const delta = last.value! - first.value!;
  return { delta, percent: first.value ? delta / first.value : null };
}
