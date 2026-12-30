import { afterEach, expect, it, vi } from "vitest";
import { groupPins, pinKey, pinScope, readPins, savePins } from "../../src/utils/pins";
import { filterRepos } from "../../src/utils/dashboard";
import type { GhRepo } from "../../src/types/github";

afterEach(() => { vi.unstubAllGlobals(); });

const rows = ["a/x", "b/x", "a/y", "b/y"].map(nameWithOwner => ({ nameWithOwner }));

it("keeps relative order on both sides and ignores absent repositories", () => {
  const keys = new Set(["name:b/y", "name:gone/x", "name:b/x"]);
  expect(groupPins(rows, keys, false)).toEqual([rows[1], rows[3], rows[0], rows[2]]);
  expect(groupPins(rows, keys, true)).toEqual([rows[1], rows[3]]);
  expect(groupPins([], keys, true)).toEqual([]);
});

it("respects archive, fork and private exclusions even for pinned rows", () => {
  const repos = rows.map((row, i) => ({ ...row, isArchived: i === 0,
    isFork: i === 1, isPrivate: i === 2 })) as GhRepo[];
  const result = filterRepos(repos, [], { search: "", orgs: new Set(), languages: new Set(),
    visibility: "public", includeArchived: false, includeForks: false });
  expect(groupPins(result, new Set(rows.map(pinKey)), true)).toEqual([repos[3]]);
});

it("tracks renames by ID and distinguishes reused paths", () => {
  const key = pinKey({ ...rows[0], id: 1 });
  expect(key).toBe(pinKey({ ...rows[1], id: 1 }));
  expect(key).not.toBe(pinKey({ ...rows[0], id: 2 }));
  expect(pinKey({ nameWithOwner: "A/X" })).toBe("name:a/x");
});

it("persists toggles independently by account, host and provider", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: data.get.bind(data), setItem: data.set.bind(data) });
  const account = { providerKind: "github", providerConfigId: "host", id: "1", login: "me" } as const;
  const scope = pinScope(account);
  expect(readPins(scope).size).toBe(0);
  expect(savePins(scope, new Set(["id:1"]))).toBe(true);
  expect([...readPins(scope)]).toEqual(["id:1"]);
  expect(readPins(pinScope({ ...account, id: "2" })).size).toBe(0);
  expect(readPins(pinScope({ ...account, providerConfigId: "other" })).size).toBe(0);
  expect(readPins(pinScope({ ...account, providerKind: "gitlab" })).size).toBe(0);
  savePins(scope, new Set());
  expect(readPins(scope).size).toBe(0);
});

it("ignores malformed and unscoped legacy values and tolerates storage errors", () => {
  for (const raw of ["{", "{}", '[null,12,"x","a/x"]']) {
    vi.stubGlobal("localStorage", { getItem: () => raw });
    expect(readPins("scope").size).toBe(0);
  }
  vi.stubGlobal("localStorage", undefined);
  expect(readPins("scope").size).toBe(0);
  expect(savePins("scope", new Set())).toBe(false);
});
