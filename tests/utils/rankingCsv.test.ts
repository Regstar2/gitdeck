import { expect, it } from "vitest";
import { rankingCsv } from "../../src/utils/rankingCsv";

// Parse quoted fields independently, including embedded CRLF.
function parse(csv: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const match of csv.slice(1).matchAll(/(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r\n)/g)) {
    row.push(match[1]?.replaceAll('""', '"') ?? match[2]);
    if (match[3] !== ",") {
      rows.push(row);
      row = [];
    }
  }
  return rows.slice(1);
}

it("preserves scope, coverage, values and dates without serializing source objects", () => {
  const rows = [
    { name: 'тест,"a"\r\n中', value: 0, error: "secret" },
    { name: "b", value: null }, { name: "excluded", value: 9 },
  ];
  const csv = rankingCsv(rows.slice(0, 2), "stars", { kind: "snapshot", observed: "2026-01-03" },
    r => r.value === null ? undefined : { start: "2026-01-01", end: "2026-01-03", delta: -5 });
  expect(csv).not.toMatch(/secret|excluded/);
  const result = parse(csv);
  expect(result).toHaveLength(4);
  expect(result[0][1]).toBe(rows[0].name);
  expect(result[0][3]).toBe("0");
  expect(result[1].slice(3, 8)).toEqual(["-5", "count", "history", "2026-01-01", "2026-01-03"]);
  expect(csv).toContain(",-5,");
  expect(result[2][3]).toBe("");
  expect(result[2][9]).toBe("unavailable");
});

it.each(["=1", " \t+2", "\r\n-3", "\u0000\u200b@x"])("escapes formula prefixes in %j", name => {
  const csv = rankingCsv([{ name, value: 2, partial: true }], "runs",
    { kind: "utc_days", start: "2026-01-01", end: "2026-01-30", observed: "2026-01-30" });
  expect(parse(csv)[0]).toEqual(["github", "'" + name, "runs", "2", "count", "utc_days",
    "2026-01-01", "2026-01-30", "2026-01-30", "partial"]);
});
