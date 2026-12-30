export interface ReleaseInput {
  id: number;
  published_at: string | null;
  draft?: boolean;
  prerelease?: boolean;
  tag_name?: string;
  assets?: { id: number; name?: string; download_count?: number; state?: string }[];
}

export function downloads(input: ReleaseInput[]) {
  const ids = new Set<number>();
  const files = new Set<number>();
  let historyComplete = true;
  let complete = true;
  const releases = [];
  for (const r of input) {
    if (r?.draft) continue;
    const published = Date.parse(r?.published_at ?? "");
    if (!Number.isSafeInteger(r?.id) || ids.has(r.id) || !Number.isFinite(published)) {
      historyComplete = false;
      complete = false;
      continue;
    }
    ids.add(r.id);
    const assets = [];
    let total: number | null = Array.isArray(r.assets) ? 0 : null;
    for (const a of Array.isArray(r.assets) ? r.assets : []) {
      if (a?.state === "deleted") continue;
      if (!Number.isSafeInteger(a?.id) || files.has(a.id)) {
        total = null;
        continue;
      }
      files.add(a.id);
      const n = a.download_count;
      const count = typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
      assets.push({ id: a.id, name: a.name || String(a.id), count });
      total = total === null || count === null ? null : total + count;
    }
    if (total === null) complete = false;
    releases.push({ id: r.id, tag: r.tag_name || "", prerelease: !!r.prerelease, published, assets, total });
  }
  releases.sort((a, b) => b.published - a.published);
  return { releases, historyComplete, total: complete ? windowTotal(releases) : null };
}

export function windowTotal(rows: { published: number; total: number | null }[], days = Infinity, now = Date.now()) {
  let sum = 0;
  for (const row of rows) {
    if (days !== Infinity && (row.published < now - days * 86400000 || row.published > now)) continue;
    if (row.total === null) return null;
    sum += row.total;
  }
  return sum;
}
