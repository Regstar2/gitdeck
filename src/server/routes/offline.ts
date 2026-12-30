import { getAuthMode } from "../authProvider";
import { retention, type OfflineState } from "../../utils/offline";
import { getActive } from "../accountStore";
import { AccountChanged, assertCurrent, bindSession, runSession, sessionRevision } from "../analyticsSession";
import { historyReport } from "../historyReport";
import { deferResponse, parseJsonBody, sendJson } from "../http";
import { configure, connectivity, eligible, generation, readCache } from "../offlineCache";
import { getProviderForAccount } from "../providers/registry";
import type { AppRouter, RouteContext } from "../router";
import { snapshot } from "../scheduler";

async function local(ctx: RouteContext) {
  const { req, res, url } = ctx;
  if (getAuthMode() !== "device") return sendJson(res, 403, { ok: false });
  const version = sessionRevision();
  const a = await getActive();
  const expected = req.headers["x-gitdeck-local"];
  if (!a || !expected || expected !== a.id) return sendJson(res, 409, { ok: false });
  const provider = await getProviderForAccount(a);
  const edit = req.method === "POST";
  const body = edit ? await parseJsonBody<{ days: number; clear: boolean }>(req, res) : null;
  if (edit && !body) {
    if (!res.headersSent) sendJson(res, 400, { ok: false });
    return;
  }
  if (version !== sessionRevision()) throw new AccountChanged();
  if (!eligible(a, provider)) return sendJson(res, 403, { ok: false, error: "Unsupported account" });
  if (body) {
    if (!retention.includes(body.days) || typeof body.clear !== "boolean") return sendJson(res, 400, { ok: false });
    configure(a, body.days, body.clear);
  }
  const status = connectivity(a.id);
  const entry = readCache(a);
  const result: OfflineState = { status, days: entry.days, account: a.id, ids: [] };
  const history = url.pathname.replace(/\/$/, "").endsWith("/history");
  if (!entry.principal || (status !== "network" && status !== "quota")) {
    if (history) return sendJson(res, 403, { ok: false });
    return sendJson(res, 200, { ok: true, ...result });
  }
  const epoch = generation(a.id);
  const session = bindSession(a, provider, entry.principal, version);
  await runSession(session, async () => {
    const { ids: selected, events } = snapshot();
    const allowed = new Set(entry.allowed);
    const ids = selected.filter(id => allowed.has(id));
    if (!history) return sendJson(res, 200, { ok: true, ...result, ids, cached: entry.cached });
    const publish = await deferResponse(() => historyReport(ctx, ids, events));
    assertCurrent();
    if (generation(a.id) !== epoch || connectivity(a.id) !== status) throw new AccountChanged();
    publish();
  });
}

export function registerOffline(router: AppRouter) {
  const handle = async (ctx: RouteContext) => {
    try { await local(ctx); }
    catch (error) { sendJson(ctx.res, error instanceof AccountChanged ? 409 : 503, { ok: false }); }
  };
  router.get("/api/offline", handle);
  router.post("/api/offline", handle);
  router.get("/api/offline/history", handle);
}
