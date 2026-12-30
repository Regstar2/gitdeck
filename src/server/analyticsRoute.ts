import { connectivity, eligible, outage, readCache } from "./offlineCache";
import { getActive } from "./accountStore";
import { currentSession, AccountChanged, assertCurrent, bindSession, invalidateSession, runSession, sessionRevision } from "./analyticsSession";
import { loadExternalAccountDraft } from "./authProvider";
import { refreshGitLabTokenIfNeeded } from "./gitlabTokenRefresh";
import { deferResponse, sendJson } from "./http";
import { getProviderForAccount } from "./providers/registry";
import type { RouteContext, RouteHandler } from "./router";

export async function resolveSession() {
  let version = sessionRevision();
  const account = await getActive();
  if (version !== sessionRevision()) throw new AccountChanged();
  if (!account || (account.ephemeral && !account.login)) return null;
  const provider = await getProviderForAccount(account);
  if (provider.kind !== account.providerKind) return null;
  if (provider.kind === "gitlab") {
    const before = account.accessToken;
    await refreshGitLabTokenIfNeeded(account, provider.config);
    if (before !== account.accessToken) {
      if ((await getActive())?.accessToken !== account.accessToken) throw new AccountChanged();
      version = sessionRevision();
    }
  }
  const identity = await provider.fetchIdentity(account.accessToken).catch(error => {
    if (version !== sessionRevision()) throw new AccountChanged();
    const transient = error?.connectivity === "transient" || error?.name === "TimeoutError" ||
      (error instanceof TypeError && /fetch failed|network|failed to fetch/i.test(error.message));
    if (eligible(account, provider)) {
      outage(account, error?.connectivity === "throttled" ? "quota" : transient ? "network" : "denied");
    }
    throw error;
  });
  if (version !== sessionRevision()) throw new AccountChanged();
  if (!identity.login || !identity.id || (account.login && identity.login !== account.login)) {
    if (eligible(account, provider)) outage(account, "denied");
    return null;
  }
  if (eligible(account, provider)) {
    const prior = readCache(account).principal;
    if (prior && prior !== String(identity.id)) outage(account, "denied");
  }
  return bindSession(account, provider, String(identity.id), version);
}

export async function verifyPublication() {
  assertCurrent();
  const account = currentSession()?.account;
  if (account && (account.source === "gh-cli" || account.source === "env")) {
    const draft = await loadExternalAccountDraft();
    assertCurrent();
    if (!draft || draft.token !== account.accessToken || draft.login !== account.login) {
      invalidateSession();
      throw new AccountChanged();
    }
  }
}

// Background jobs use the same verified boundary as HTTP handlers.
export async function withAnalytics<T>(job: () => Promise<T>) {
  if (currentSession()) {
    assertCurrent();
    return job();
  }
  const session = await resolveSession();
  if (!session) throw new Error("Cannot verify account");
  return runSession(session, async () => {
    const result = await job();
    await verifyPublication();
    assertCurrent();
    return result;
  });
}

export async function analyticsRoute(ctx: RouteContext, handler: RouteHandler) {
  const { res, url } = ctx;
  try {
    const session = await resolveSession().catch(error => {
      if (error instanceof AccountChanged) throw error;
      return null;
    });
    if (!session) {
      const account = await getActive();
      const reason = account && connectivity(account.id);
      if (reason === "network" || reason === "quota") {
        res.setHeader("X-Gitdeck-Offline", reason);
        return sendJson(res, 503, { ok: false, error: reason });
      }
      if (reason === "denied") res.setHeader("X-Gitdeck-Offline", reason);
      invalidateSession();
      return sendJson(res, 401, { ok: false, needsAuth: true, error: "Cannot verify account" });
    }
    res.setHeader("X-Gitdeck-Session", session.publicId);
    const expected = ctx.req.headers["x-gitdeck-session"];
    if (expected && expected !== session.publicId) throw new AccountChanged();
    const path = url.pathname.replace(/\/$/, "");
    const generic = ["/api/repos", "/api/issues", "/api/prs", "/api/notifications",
      "/api/notifications/read", "/api/notifications/read-all"].includes(path);
    if (!generic && (session.provider.kind !== "github" ||
        new URL(session.provider.config.baseUrl).origin !== "https://api.github.com")) {
      return sendJson(res, 403, { ok: false, error: "Unsupported provider" });
    }
    await runSession(session, async () => {
      const publish = await deferResponse(() => handler(ctx));
      await verifyPublication();
      assertCurrent();
      const reason = connectivity(session.account.id);
      if (reason === "network" || reason === "quota") res.setHeader("X-Gitdeck-Offline", reason);
      publish();
    });
  } catch (error) {
    if (!(error instanceof AccountChanged)) throw error;
    sendJson(res, 409, { ok: false, error: "Account changed" });
  }
}
