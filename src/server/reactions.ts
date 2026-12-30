import { summarize, type Item, type Kind } from "../utils/reactions";
import { restApi, type RestResult } from "./githubClient";

const sources: [string, Kind[]][] = [
  ["issues?state=all&sort=created&direction=desc", ["issues", "pulls"]],
  ["issues/comments?sort=created&direction=desc", ["comments"]],
  ["pulls/comments?sort=created&direction=desc", ["reviews"]],
  ["releases?", ["releases"]],
];

export async function collectReactions(repo: string, start: number, end: number,
  request: (path: string) => Promise<RestResult<Item[]>> = restApi) {
  const groups = await Promise.all(sources.map(async ([path, kinds]) => {
    const items: Item[] = [];
    let incomplete = true;
    let denied = false;
    for (let page = 1; page <= 2; page++) {
      const separator = path.endsWith("?") ? "" : "&";
      const url = `/repos/${repo}/${path}${separator}per_page=100&page=${page}`;
      const result = await request(url).catch(() => null);
      if (!result) break;
      if (!result.ok) {
        denied = result.status === 401 || result.status === 403;
        break;
      }
      if (!Array.isArray(result.data)) break;
      items.push(...result.data);
      if (result.data.length < 100) {
        incomplete = false;
        break;
      }
    }
    return kinds.map(kind => summarize(kind, items, start, end, incomplete, denied));
  }));
  return groups.flat();
}
