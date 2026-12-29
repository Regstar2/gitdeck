export const retentionDays = 400;
const dayMs = 86400000;

export interface Observation {
  date: string;
  observedAt: string | null;
  stars: number | null;
  forks: number | null;
}

export type History = Record<string, Observation[]>;

function day(value: string) {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid UTC day");
  }
  return ms;
}

export function firstDay(today: string) {
  return new Date(day(today) - (retentionDays - 1) * dayMs).toISOString().slice(0, 10);
}

export function range(rows: Observation[], from: string, to: string) {
  const span = day(to) - day(from);
  if (span < 0 || span >= retentionDays * dayMs) throw new RangeError("Invalid history range");
  return rows.filter(row => row.date >= from && row.date <= to);
}

export function count(value: unknown) {
  if (value == null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error("Invalid counter");
  }
  return value;
}

export function upsert(history: History, key: string, row: Observation) {
  const list = history[key] ??= [];
  const index = list.findIndex(old => old.date === row.date);
  if (index < 0) {
    list.push(row);
    list.sort((a, b) => a.date.localeCompare(b.date));
  } else if ((list[index].observedAt ?? "") <= (row.observedAt ?? "")) {
    list[index] = row;
  }
}

// Only scoped legacy files may enter this function. Never copy arbitrary payload fields.
export function decode(input: unknown, legacy: boolean, today: string): History {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid history");
  const history: History = {};
  const start = firstDay(today);
  for (const [key, rows] of Object.entries(input)) {
    if (!/^id:[A-Za-z0-9_+=/-]+$/.test(key) || !Array.isArray(rows)) {
      if (legacy) continue;
      throw new Error("Invalid repository history");
    }
    for (const row of rows) {
      try {
        day(row.date);
        const observedAt = legacy ? null : row.observedAt;
        if (observedAt !== null && (new Date(observedAt).toISOString() !== observedAt ||
            observedAt.slice(0, 10) !== row.date)) throw new Error("Invalid observation time");
        if (!legacy && (!("stars" in row) || !("forks" in row))) throw new Error("Incomplete record");
        const stars = count(row.stars);
        const forks = count(row.forks);
        if (row.date > today) throw new Error("Future observation");
        if (row.date < start || (legacy && stars === null && forks === null)) continue;
        if (legacy) upsert(history, key, { date: row.date, observedAt, stars, forks });
        else {
          const list = history[key] ??= [];
          if (list.length && list[list.length - 1].date >= row.date) throw new Error("Invalid day order");
          list.push({ date: row.date, observedAt, stars, forks });
        }
      } catch (error) {
        if (!legacy) throw error;
      }
    }
  }
  return history;
}
