export function backoff(attempt: number, random = Math.random()) {
  return Math.min(8000, Math.round(500 * 2 ** attempt * (1 + random)));
}

export function quota(response: Response, detail = "", now = Date.now()) {
  const { headers, status } = response;
  const retry = headers.get("retry-after")?.trim();
  const after = retry && (/^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry));
  const empty = (headers.get("x-ratelimit-remaining") ?? headers.get("ratelimit-remaining")) === "0";
  const reset = Number(headers.get("x-ratelimit-reset") ?? headers.get("ratelimit-reset")) * 1000;
  const limited = status === 429 || (status === 403 && (empty || retry)) ||
    /rate[_ -]?limit|abuse detection/i.test(detail);
  const until = Math.max(after && Number.isFinite(after) ? after : 0,
    (empty || status === 429) && Number.isFinite(reset) ? reset : 0);
  const pause = limited || empty || (status >= 500 && retry);
  const reason = status === 401 ? "auth" : limited ? "throttled" :
    status === 403 || /forbidden/i.test(detail) ? "denied" :
    [405, 501].includes(status) || /undefinedField|cannot query field|doesn't exist/i.test(detail) ? "unsupported" :
    status >= 500 || status === 408 ? "transient" : !response.ok || detail ? "permanent" : null;
  return { reason, until: pause ? (until > now ? until : now + 60000) : 0 };
}
