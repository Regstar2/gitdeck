import { counts, type Activity } from "./activity";
import { day, utc } from "./recovery";
import type { Report } from "./historyReport";

export function week(now: number, current: boolean) {
  const monday = Date.parse(utc(now)) - ((new Date(now).getUTCDay() + 6) % 7) * day;
  const start = current ? monday : monday - 7 * day;
  return { current, from: utc(start), to: utc(current ? now : monday - day),
    prior: utc(start - 7 * day), before: utc(start - day), until: current ? now : monday };
}

export type Cell = { value: number | null; prior: number | null; partial: boolean };
export function cell(value: number | null, prior: number | null = null, partial = false): Cell {
  return { value, prior: partial || value === null ? null : prior, partial };
}

export function total(cells: Cell[]) {
  const sum = (key: "value" | "prior") => cells.length && cells.every(c => c[key] !== null)
    ? cells.reduce((n, c) => n + c[key]!, 0) : null;
  return cell(sum("value"), sum("prior"), cells.some(c => c.partial));
}

export function historyCell(current: Report["total"], previous: Report["total"] | undefined, net: boolean) {
  const key = net ? "net" : "value";
  return cell(current[key], previous && !previous.partial ? previous[key] : null, current.partial);
}

export function activityCells(data: Activity, period: ReturnType<typeof week>) {
  function measure(from: string, index: number) {
    const values = Array.from({ length: 7 }, (_, i) => counts([data], utc(Date.parse(from) + i * day))[index]);
    return values.some(v => v === null) ? null : values.reduce<number>((n, v) => n + v!, 0);
  }
  return [0, 1, 2, 3, 4].map(i => cell(measure(period.from, i), period.current ? null : measure(period.prior, i)));
}
