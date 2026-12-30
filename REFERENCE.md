# Gitdeck

### Read-only access during GitHub outages

With the local server running, a saved GitHub.com account can view the
last successful repository summary and its selected history during a network
failure or quota pause. Retry reloads the dashboard through normal request
limits. The local view does not collect samples or queue operations.
External CLI and environment credentials require live verification.

Live dashboard responses stay in memory for five minutes. Under Insights →
Analytics sync → Response cache, choose 1, 7 (default) or 30 days, or 0
to disable summary storage. The server keeps up to 500 repository names,
IDs and star/fork counts with their original UTC timestamp. Expired summaries
are discarded on access. Clearing the summary preserves the verified principal
and accessible repository IDs for history reads. Sign-out, account removal
and known access denial invalidate offline access. History retains its own
400-day window. These files are local private data and are not encrypted.

### Retained history

Expand Analytics sync → History in Insights. Save a selection first. Choose the
whole selection or one repository. Dates are inclusive UTC days within the
400-day retention window. Up to 31 days use daily rows, up to 120 use Monday
weeks, and longer ranges use calendar months. Edge buckets are clipped.

Stars and forks show the last shared observation and net change. Views,
clones and recovered commits sum shared days only. Missing days stay blank.
Recovered commits have source dates but no collection timestamp. Corrections
to traffic are marked from the first revision recorded by this version.
Download increases use comparable asset inventories within the range, grouped
by interval end. A missing baseline or different start days across repositories
prevent an account interval. CSV includes the actual interval timestamps.
Previous-period differences require two complete equal-length windows in the
same selection. Download intervals are excluded from that comparison.

### Automatic and manual analytics sync

In Insights, expand Analytics sync, select 1–100 repositories and save.
Sync now works even with Daily unchecked. Daily is opt-in. Enabling it
starts a collection, as does starting the backend with an enabled selection.
The server checks once a minute and schedules the next run 24 hours after
the last start, including manual starts. Provider cooldowns can defer work.
Only the verified active GitHub.com account participates. The server stores
stable IDs and the daily preference in an account-specific sync file under
~/.gitdeck. Changing dashboard filters does not change this selection.
Saving replaces the schedule and clears its in-memory status. Status and
attempt times reset on restart. Failed or unavailable metrics can overlap
with recorded metrics at repository level. Only daily snapshot gauges are
collected by this job.

A stopped backend, a sleeping computer or a powered-off computer cannot
collect observations. No browser tab is required. There is no replay of
missed intervals or OS service installation.

### Synchronization limits

Server jobs can pass an AbortSignal as the second argument to collectDailySnapshots.
Concurrent collectors for a verified scope are rejected. Call syncStatus() in that
session for the last repository coverage, incomplete flag, running state, failure
category and retryAt (Unix milliseconds or null). State is local to the process.
Identity verification precedes this budget. A fresh snapshot uses a new inventory
and can reuse cached owners. Re-run incomplete observations after the pause.

Scoped reads share six slots. Background work can use two slots and starts only
below 90 reads in a rolling minute. Foreground reads take priority up to 600
shared attempts per minute. Provider cooldowns override these ceilings.
Network failures and transient HTTP errors get up to two retries with jitter.
GitHub release pagination stops after 100 pages and rejects incomplete inventories.

### Daily GitHub traffic archive

Fresh repository insights archive the views and clones requested by that refresh.
Each account and stable repository ID has its own versioned .traffic.json file.
The server retains 400 UTC days and prunes on write. No additional polling is scheduled.

GET /api/repo-insights?history=traffic&repo=OWNER/NAME&from=YYYY-MM-DD&to=YYYY-MM-DD
returns inclusive views and clones series for one accessible repository. Each
total covers known counts only, including provisional days. Earliest and latest
refer to the requested range. A partial day stays partial until refreshed after
midnight UTC. Missing counts remain null, with outside-window indicating dates
before the rolling 14-day window. Daily uniques belong only to that repository
and day. They cannot be added to estimate distinct people across days or repos.

### Observed GitHub release downloads

Fresh repository insights save normalized asset counters when release pagination
finishes. Cache hits do not collect samples. Each verified GitHub scope and stable
repository ID has a separate versioned JSON file ending in .downloads.json.
Reads cover 400 UTC days. Writes prune older samples for that repository.
Storage grows with refresh frequency and asset count. No scheduler is added.

Server callers can use readDownloadHistory(repos, from, to) in a verified session
with accessible repositories and inclusive UTC dates. Each inventory includes
its lifetime cumulative count and the release and asset metadata at observation.
The first complete inventory in range establishes the baseline. Subsequent
observedIncrease values approximate changes between actual observation times.
They include only comparable release and asset IDs. A measured zero means no
counter movement. Null means nothing could be compared. Incomplete inventories
never replace a baseline. New IDs, removals and resets have separate statuses.
Repository and account sums cover only measured pairs within the range.
Coverage reports compared pairs, all candidate rows including baselines,
incomplete observations and repositories with measurements. Repositories can
have different interval boundaries. No changes are allocated to individual days.

### Local analytics history

Fresh repository responses supply six point-in-time gauges where supported:
stars, forks, subscribers, open issues, open pull requests and visible releases.
Each UTC day keeps the latest successful value and observation time per metric,
plus the latest attempt and status. Missing values never imply zero. Cached
dashboard reads do not write samples. Rolling activity, reactions and CI
windows are excluded because they do not represent daily observations.

Server jobs can call `collectDailySnapshots(ids)` with 1–100 stable IDs. The
active provider lists accessible repositories once and only matching IDs
are persisted. Repository status totals overlap for partial results.
Gitdeck stores the observations in
`~/.gitdeck/snapshots.<scope>.history.json`. The scope hashes the provider, instance
and verified principal ID. Version 1 groups daily rows by stable repository ID.
The source window is a single instant (`observedAt` in UTC, null for day-only
imports). Each metric covers one observation when numeric, including zero.
Null means unavailable. Absent days have no sample. Charts show the last 30
complete pairs. No background collection or interpolation occurs.

The server reads up to 400 inclusive UTC days and prunes older rows on the
next successful write for that scope. At most 400 rows per repository are
retained independently of response cache expiration. JSON works on Node 20
without a database driver. Each refresh reads and replaces the scope file,
temporarily requiring space for two copies. New files request mode 0600 and
new directories 0700. On Windows protect the user profile with its ACL.

On first write only, scoped snapshots with stable IDs are imported. Original
files remain unchanged for recovery. Unscoped snapshots.json, name keys and
malformed records are excluded. Earlier providers may have reported missing
values as zero. For recovery stop all backends before repairing a copy.
A leftover .pending file after a crash blocks writes (readers still use the
committed version). Move it aside only after stopping all writers.

Removing a login invalidates access but retains local history for the same
verified identity. To erase one scope, stop Gitdeck and remove its history,
pending and matching snapshots.<scope>.json together to prevent reimport.
The scope is the SHA-256 hex digest of the compact JSON array of provider kind,
base URL origin, pathname without trailing slashes and string principal ID.
Leave other scopes and the unassigned legacy file untouched.

### Comparison CSV

Choose a GitHub ranking metric. Export includes checked rows in table order,
or all filtered rows when none are checked. The button shows the row scope
and repository count. The browser builds the file locally from loaded values.

UTF-8 with BOM, comma delimiter, CRLF records. Text is quoted with doubled
quotes. Formula-like text gets a leading apostrophe, including after invisible
prefixes. Columns in order:

- provider (github), repository (owner/name), metric (ranking key),
  value (numeric), unit (count).
- period, period_start, period_end. Snapshot and lifetime have no bounds.
  UTC days are inclusive (14 for traffic, 30 for runs, releases and commits).
  Rolling reactions use exact UTC timestamps. History rows (stars_change,
  forks_change) contain the signed difference between first and last known
  snapshots and their dates. Missing bounds remain blank.
- observed_at is the UTC source snapshot time or query reference time for
  runs, commits and reactions. Cached results can be older.
- status is complete, partial (known subtotal) or unavailable (blank value).
  Zero is explicit. Coverage describes the ranking count, not the presence
  of every daily sample. Provider limits still apply, including the first
  ten repositories for reactions. Export does not retry missing data.

### GitHub Actions analytics

Expand GitHub Actions to query the selected repositories sequentially for
7, 30 or 90 UTC days including today. Each repository and run ID counts once
on its creation date, using the latest known attempt. The success rate divides
completed successes by completed successes plus failures. A dash means no
denominator or unavailable data. Skips and timeouts fall under Other.
Expand a repository and workflow to open individual runs.

Totals include only returned data. GitHub retention and deletions can hide
older runs. An asterisk flags incomplete coverage, including the 1,000-run
cap per repository. Workflow state is checked for empty periods using the
first 100 workflows. If no active workflow appears and more pages exist,
the state is unknown. Complete results are cached for five minutes.
No duration is inferred from the last update time.

### Release activity

Choose the last 7, 30, 90 or 365 UTC days including today and filter by
release type. Only published GitHub releases count. Drafts and bare tags
are excluded. The chart shows daily counts. Age is measured in full days
since the latest matching publication. The mean gap uses consecutive
publication times within the window, pooled across repositories for the
total. Incomplete histories contribute only observed releases. Unavailable
repositories are excluded and flagged. These metrics do not affect health.

### Development activity

Expand Development activity for the filtered GitHub repositories or choose one.
The last 7, 30 or 90 UTC days include today. Each default branch counts a SHA
once by committer date. The same SHA in two repositories counts twice.
Issues and PRs open on creation. Only currently closed issues count by latest
closure. Reopened items lose their closure count. Merged PRs use the merge
date, other closed PRs use the closure date, independently of creation.

The daily table and totals sum available sources only. A dash means unavailable.
Each repository uses up to ten pages of 100 commits and ten pages of issues
and PRs updated since the start, without Search. A full tenth page, failure
or missing branch excludes the affected source. Rate limits stop further loads.
Complete results are cached in memory per account and range for five minutes.

### GitHub reactions

Expand Reactions to load the first ten filtered repositories or select one.
Totals use current reaction summaries for content created in the last 7, 30 or
90 rolling days, including the start and excluding the instant loading began.
Reaction dates are unknown. Partial totals include only measured values.

The REST issues list includes PRs, classified by pull_request. Conversation
comments on both use issues/comments. Inline review comments use pulls/comments.
Releases exclude drafts and use creation time, not publication time. These four
lists expose reactions.total_count and eight counters. Review bodies and
Discussions are outside this view. No reactor lists are requested.
Each list is capped at two pages of 100, shared by issues and PRs for bodies.
A full second page, failed request or missing summary marks partial coverage.
A dash means no measurement. List links open GitHub without the date filter.

### Repository audience

GitHub totals cover the filtered repositories. Watchers are notification subscribers
from GraphQL Repository.watchers.totalCount. REST watchers_count can mirror stars.
A dash indicates missing data. Counts are summed per repository, so the same
person can contribute to multiple repositories.

Net changes compare the first and last available UTC snapshots (up to 30 observations).
The combined change requires identical endpoint dates for every selected repository.
Gaps are possible. Received Stars lists current stars with recorded timestamps and
cannot reconstruct removals or historical totals.

### Label board

Open Issues and toggle Label board to see all filtered results before pagination.
No Projects access is needed. Under Column labels, enter one exact label per column
or leave it blank to disable matching. Matching ignores case and uses the first match
from left to right. Unmatched issues appear under Unclassified. Counts cover only
loaded issues. Cards link to the original issue. The board never edits labels.
Mappings and sidebar filters are stored locally per account and provider.
Older shared filters are ignored because their owner is unknown.

### Repository topics

In Repositories, expand Topics in the sidebar. Selecting several topics matches any of them.
Counts reflect the other filters, including pinned-only mode, before topic selection.
Optional grouping shows all topics of matching repositories on the current page.
A repository can appear in several groups but counts once for totals, pagination and export.
Changing accounts resets topic selection and grouping.

GitHub returns up to 20 topics per repository in the existing list query. Missing,
incomplete or unsupported metadata appears as Topics unavailable. No topics means
the provider returned a complete empty list. This feature is read-only.

> The initial scaffolding of this repository was produced in an AI-assisted session with [Claude Code](https://claude.com/claude-code). From here on, code is reviewed and maintained by humans, and contributions are welcome.

<p align="center">
  <a href="https://discord.gg/YrZPHAwMSG"><img src="https://img.shields.io/discord/1470772941296894128?color=5865F2&logo=discord&logoColor=white&label=Discord" alt="Discord" /></a>
</p>

<p align="center">
  <a href="https://repostars.dev/?repos=debba%2Fgitdeck&theme=dark"><img src="https://repostars.dev/api/embed?repo=debba%2Fgitdeck&theme=dark" alt="RepoStars" /></a>
</p>

An open-source, local dashboard to explore repositories, issues, pull requests, traffic, and CI activity across multiple accounts on GitHub, GitLab, and Forgejo-compatible forges (Codeberg, self-hosted) — from a single interface.

## Demo

<div align="center">
  <img src="public/demo.gif" alt="Gitdeck demo" />
</div>

## What it does

The dashboard pulls data from the GitHub REST and GraphQL APIs and organizes it into a few different views:

- **Repositories** — paginated grid with description, language, stars, forks, open issues, last push and a per-repo health score. Filter by organization, language, visibility, forks/archived; sort by stars, recent activity, etc.
- **Issues / Pull Requests** — cross-repo lists with the same filter sidebar, useful for triage across many projects.
- **Insights** — overview of all repos with alerts ("issues need attention", "security alerts need attention", "no push for X days"), opportunities, and correlations between traffic and recent activity. Each repo gets a status (Strong / Watch / Risky).
- **Alerts** — dedicated security-alert view for Dependabot and code scanning findings, so you can jump straight to the repos that need attention.
- **Daily digest** — short per-repo summary of the day's movement (stars, forks, issues), with an executive summary you can copy as Markdown. Optionally augmented by an OpenAI-generated narrative when `OPENAI_API_KEY` is configured.
- **Board** — Kanban-style view that groups issues into columns (Backlog, To-do, In progress, Ready, In review, etc.).

### Per-repository view

Open any repository to see:

- **Overview** — stars, forks, open issues, owner, license, default branch, last push.
- **Security and quality** — Dependabot and code scanning alert summaries for the repository, with a fallback note when GitHub does not expose the data.
- **Actions** — recent workflow runs.
- **PRs** and **Issues** — open and recent items, paginated.
- **Releases** — release history.
- **Forks** — list of forks, sortable by most stars or recent push.
- **Traffic** — views and clones for the last 14 days, unique visitors/cloners, top referrers, popular paths.
- **Mentions** — references to the repo found via GitHub code/issue search, including previous names of the project.
- **Dependents** — repository relationships, where available.
- **Languages and trend charts** — language breakdown and stars/forks history.
- **Contributors** — paginated list with commit counts.

## Architecture

The app is a single repository with two cooperating processes:

- **Backend** — a Node HTTP server (`src/server.ts` bootstraps it, `src/server/app.ts` builds the request handler) that handles GitHub OAuth (Device Flow), proxies all REST/GraphQL calls, caches responses on disk, and exposes a small JSON API under `/api/*`. Endpoints are registered per domain in `src/server/routes/*` on a [find-my-way](https://github.com/delvedor/find-my-way) router (`src/server/router.ts`); GraphQL documents live in `src/server/graphql/*`. The GitHub token is stored locally under `~/.gitdeck/` and **never exposed to the browser**.
- **Frontend** — a React 19 + Vite SPA (`src/main.tsx`, `src/App.tsx`, `src/components/*`, `src/api/*`) that consumes the backend's `/api/*` endpoints.

In production both are served by the Node process: Vite builds the SPA into `dist/client/` and the server falls back to `index.html` for non-API routes.

### Tech stack

| Layer       | Tech                                           |
| ----------- | ---------------------------------------------- |
| Language    | TypeScript                                     |
| Frontend    | React 19, Vite 8                               |
| Backend     | Node `http` + `tsx` watch (dev), compiled JS in production |
| Tests       | Vitest + jsdom                                 |
| Tooling     | `concurrently`, `tsc`                          |

### Translations

UI translations live in `src/i18n/`, with one dictionary file per language. See [docs/translations.md](docs/translations.md) for the workflow to edit text or add another language.

## Prerequisites

- **Node.js 20+** (anything that supports native `fetch` and ESM is fine).
- A **GitHub OAuth App** with **Device Flow enabled** (see next section).
- (Optional) An **OpenAI API key** if you want AI-generated daily digest summaries.

## Configure GitHub

The dashboard talks to GitHub using a personal **OAuth App** with the **Device Authorization Flow**. This means you keep ownership of the credentials and there is no client secret to manage. You only have to do this once.

### 1. Create the OAuth App

1. Go to <https://github.com/settings/developers> → **OAuth Apps** → **New OAuth App**.
   (For an org-owned app, use **Settings → Developer settings → OAuth Apps** on the organization instead.)
2. Fill in the form:
   - **Application name** — anything, e.g. `Gitdeck (local)`.
   - **Homepage URL** — `http://127.0.0.1:8765` (or any URL you control; this is informational).
   - **Authorization callback URL** — `http://127.0.0.1:8765` will do. Device Flow does not actually use a redirect, but GitHub requires the field.
3. Click **Register application**.

### 2. Enable Device Flow

On the OAuth App's settings page, tick **Enable Device Flow** and **Update application**. This is required — without it, sign-in will fail with `unsupported_grant_type`.

### 3. Copy the Client ID

You only need the **Client ID** (it looks like `Iv1.xxxxxxxxxxxxxxxx` or `Ov23li...`). **Do not** generate a client secret — Device Flow does not use one, and the dashboard never reads it.

### 4. Export it before starting the server

```bash
export GITHUB_CLIENT_ID=Iv1.xxxxxxxxxxxxxxxx
```

You can also put it in a `.env` file or your shell profile. The server reads `process.env.GITHUB_CLIENT_ID` at startup and will refuse to start the OAuth flow without it.

### 5. Sign in from the UI

When you open the dashboard for the first time, it will:

1. call the backend, which asks GitHub for a **device code**;
2. show you a short **user code** and a verification URL (typically <https://github.com/login/device>);
3. you paste the code on GitHub and approve the requested scopes;
4. the backend exchanges the device code for an access token and stores it in `~/.gitdeck/` — **the token never reaches the browser**.

Granted scopes default to `repo read:org project read:user user:email`. To narrow them, set `GITHUB_OAUTH_SCOPES` (see [Configuration](#configuration)). If you ever want to revoke access, remove the app from <https://github.com/settings/applications> and delete the local token file under `~/.gitdeck/`.

## Configuration

The server reads its configuration from environment variables:

| Variable               | Required | Default                                        | Purpose                                          |
| ---------------------- | -------- | ---------------------------------------------- | ------------------------------------------------ |
| `GH_AUTH_MODE`         | no       | `device`                                       | Auth source: `device` (OAuth Device Flow), `gh-cli` (reuse local `gh` CLI), or `token` (use `GITHUB_TOKEN`). Aliases accepted: `GITHUB_AUTH_MODE`, `GITHUB_MODE`. |
| `GITHUB_CLIENT_ID`     | only `device` | —                                         | Client ID of your GitHub OAuth App (Device Flow) |
| `GITHUB_OAUTH_SCOPES`  | no       | `repo read:org project read:user user:email`   | OAuth scopes requested at sign-in (Device Flow)  |
| `GITHUB_TOKEN`         | only `token` | —                                          | Personal access token used when `GH_AUTH_MODE=token` |
| `HOST`                 | no       | `127.0.0.1`                                    | Interface the server binds to                    |
| `PORT`                 | no       | `8765`                                         | Port the server listens on                       |
| `OPENAI_API_KEY`       | no       | —                                              | Enables AI-generated daily digest narratives     |
| `GITLAB_CLIENT_ID`     | no       | —                                              | Enables GitLab OAuth when paired with `GITLAB_CLIENT_SECRET` |
| `GITLAB_CLIENT_SECRET` | no       | —                                              | OAuth application secret for the selected GitLab instance |
| `GITLAB_REDIRECT_URI`  | no       | inferred from request                          | Exact GitLab OAuth callback URL, ending in `/api/auth/gitlab/callback` |
| `GITLAB_OAUTH_INSTANCE_URL` | no  | `https://gitlab.com`                           | GitLab instance on which the configured OAuth app is registered |
| `OPENAI_DIGEST_MODEL`  | no       | `gpt-4.1-mini`                                 | Model used for digest narratives                 |
| `GITDECK_DIAGNOSTICS`  | no       | —                                              | Set to `1` to log provider call durations        |

### Authentication modes

The dashboard can obtain a GitHub token in three different ways. Pick the one that fits your setup:

- **`device` (default)** — OAuth App + Device Flow, as described above. The token is stored under `~/.gitdeck/` and refreshed via the in-app sign-in screen. Requires `GITHUB_CLIENT_ID`.
- **`gh-cli`** — if you already use the [GitHub CLI](https://cli.github.com/), set `GH_AUTH_MODE=gh-cli` and the server will read the token by running `gh auth token` on each request (cached in-process for 60s). No OAuth App is needed; the scopes are whatever your `gh` session already has. Run `gh auth refresh -h github.com -s repo,read:org,project` if you need extra scopes.
- **`token`** — bring-your-own personal access token. Set `GH_AUTH_MODE=token` and export `GITHUB_TOKEN=<your-pat>`. Useful for headless / CI-style deployments. Use a classic token with the `repo`, `read:org` and `project` scopes: fine-grained tokens cannot read notifications or user-owned Projects v2, so the Inbox and Board tabs fail with them.

In `gh-cli` and `token` modes the device-flow sign-in screen is hidden; the server treats the configured source as authoritative.

Tokens and snapshots are persisted under `~/.gitdeck/`. The server automatically migrates data from older installations on first start. Browser preferences and cached dashboard data also migrate automatically to the Gitdeck storage keys.

### GitLab accounts

Choose **GitLab** from the account picker. The instance URL defaults to `https://gitlab.com`; replace it to connect a self-hosted instance, including installations hosted under a URL path. You can always authenticate with a personal access token carrying the `api` scope.

OAuth is shown when `GITLAB_CLIENT_ID` and `GITLAB_CLIENT_SECRET` are configured. Register an OAuth application on the target GitLab instance with scopes `api`, `read_user`, and `read_repository`. Its redirect URI must be `http(s)://<gitdeck-host>/api/auth/gitlab/callback`; set `GITLAB_REDIRECT_URI` when the URL cannot be inferred from the incoming request. OAuth application credentials are instance-specific: set `GITLAB_OAUTH_INSTANCE_URL` for a self-hosted instance. Other instances remain available through personal access tokens.

The initial integration supports repositories, issues, merge requests, and pending todos in the inbox. GitLab CI, traffic, and repository detail APIs are not enabled yet.

### Quick env setup

```bash
export GITHUB_CLIENT_ID=Iv1.xxxxxxxxxxxxxxxx
# optional
export OPENAI_API_KEY=sk-...
```

## Install

```bash
npm install
```

## Run in development

Starts the API server (with file-watch reload) and the Vite dev server in parallel. The Vite dev server proxies `/api` to the backend on port `8765`.

```bash
npm run dev
```

Then open <http://127.0.0.1:5173>. On first launch the UI will walk you through the GitHub Device Flow sign-in.

If you only want one of the two processes:

```bash
npm run api    # backend only, on http://127.0.0.1:8765
```

## Build

Type-checks the server, compiles it to `dist/`, and produces the production frontend bundle under `dist/client/`:

```bash
npm run build
```

## Run the production build

After `npm run build`, the Node server can serve both the API and the built SPA from a single port:

```bash
npm start
# or, equivalently
npm run serve
```

Then open <http://127.0.0.1:8765>.

`npm run preview` is also available if you want to preview only the static frontend through Vite (no backend).

## Run with Docker

A multi-stage `Dockerfile` and a `docker-compose.yml` are provided. The image builds the server + SPA bundle and runs as a non-root user; tokens and snapshots are persisted to a named volume mounted at `/home/node/.gitdeck`.

If you already have an older compose file, update the persistent volume mount to `/home/node/.gitdeck` so the login state survives restarts.

With Docker Compose (recommended):

```bash
cat > .env <<'EOF'
GITHUB_CLIENT_ID=Iv1.xxxxxxxxxxxxxxxx
# Optional — enables AI-generated daily digest narratives
OPENAI_API_KEY=sk-...
# Optional overrides
# OPENAI_DIGEST_MODEL=gpt-4.1-mini
# GITHUB_OAUTH_SCOPES=repo read:org project read:user user:email
EOF
docker compose up -d --build
# open http://127.0.0.1:8765
```

With plain Docker:

```bash
docker build -t gitdeck .
docker run -d --name gitdeck \
  -p 8765:8765 \
  -e GITHUB_CLIENT_ID=Iv1.xxxxxxxxxxxxxxxx \
  -e OPENAI_API_KEY=sk-... \
  -v gitdeck-data:/home/node/.gitdeck \
  gitdeck
```

The container forwards `GITHUB_CLIENT_ID`, `GITHUB_OAUTH_SCOPES`, `OPENAI_API_KEY` and `OPENAI_DIGEST_MODEL` from the host environment (or `.env` with Compose) — see [Configuration](#configuration) for the full list. It sets `HOST=0.0.0.0` so the server is reachable from outside. To wipe the stored token (full logout) remove the volume: `docker volume rm gitdeck-data`.

## Test & type-check

```bash
npm test          # vitest run
npm run typecheck # tsc --noEmit
```

Tests live under `tests/` and mirror the structure of `src/` (see [AGENTS.md](AGENTS.md)).

### Load diagnostics

Base dashboard loads retain the latest 50 measurements in memory, including time to first content, total duration, cache hits, deduplicated requests, and network requests. In the browser console, enable per-load logging with:

```js
localStorage.setItem("gitdeck.diagnostics", "1")
```

Provider-side call counts and timings are available from `GET /api/diagnostics/provider-metrics`. Set `GITDECK_DIAGNOSTICS=1` to also log every measured provider operation on the server.

## Project layout

```
.
├── index.html                 # SPA entrypoint consumed by Vite
├── src/
│   ├── main.tsx               # React bootstrap
│   ├── App.tsx                # Top-level component & routing
│   ├── api/                   # Browser-side API client (calls /api/*)
│   ├── components/            # UI: views, modals, common, sidebar, top bar
│   ├── styles/                # CSS modules (tokens, layout, views, modals, …)
│   ├── server.ts              # Node HTTP server entrypoint
│   ├── server/                # OAuth, GitHub client, caches, digests, insights
│   ├── types/github.ts        # Shared TypeScript types
│   └── utils/                 # Pure logic (covered by unit tests)
├── tests/                     # Vitest suites mirroring src/
├── docs/                      # Contributor documentation
├── public/                    # Static assets (demo media)
├── vite.config.ts
├── tsconfig.json              # Frontend TS config
└── tsconfig.server.json       # Server TS config (build → dist/)
```

## Status

Early scaffolding. APIs, modules, and the UI are still being shaped — expect rapid changes. Star the repo and join Discord to follow along.

## Community

- [Discord server](https://discord.gg/YrZPHAwMSG) — suggest features, report issues, or just say hi.

## Contributing

Before opening a PR, please skim [AGENTS.md](AGENTS.md) for the project conventions (English-only identifiers, pure logic in `src/utils/` with mirrored tests, no GitHub tokens on the browser, etc.) and run `npm test` + `npm run build`.

## License

MIT License — see [LICENSE](LICENSE).

### Milestone calendar

List and calendar share filters and loaded open milestones. Both use UTC calendar days.
Date-only values retain their date. Timestamps with offsets are converted to UTC.
A milestone becomes overdue at midnight UTC after its due day. The grid shows one
month, while the deadline lists below include all matching months and undated work.

### Closed-issue statistics (GitHub)

In Overview, select a 7-, 30-, or 90-day period (including today), or a custom
inclusive UTC calendar date range, then load closed issues. The total and trend
cover all loaded repositories matching the shared filters; the breakdown follows
the overview pagination. Counts are distinct currently closed GitHub issues whose
authoritative `closed_at` is in the range, including reclosed issues only at their
latest closure date. Pull requests, currently reopened issues and historical
closure events are excluded.

The server enumerates repository issues updated since the start boundary using
REST pagination, then filters by `closed_at`; it does not rely on the Search API's
1,000-result cap. Only completely queried repositories contribute to totals;
incomplete coverage is explicitly marked and the trend is hidden. Successful
results are cached for five minutes by account, repository and period. Refresh
bypasses that cache. Counts reflect the accessible repository list and data read
at query time, not an atomic historical snapshot; concurrent issue changes,
deleted issues, inaccessible repositories or missing historical events cannot
be reconstructed. Non-GitHub providers do not support this metric.

## Local repository pins

Use **Pin** or **Unpin** in Repositories or Overview. **Pinned only** narrows
the current filters. Pins keep the selected sort order within each group.
The browser stores IDs per provider, host configuration and account.
Older rows without IDs use the lowercase owner/repository path. Pin again
after a path change or when a previously missing ID becomes available.
Pins never change stars or other remote settings.
