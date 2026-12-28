# Running Gitdeck on Windows with GitHub CLI

Use PowerShell, Git, an authenticated GitHub CLI and Node.js 24 with npm 11.
Run in a new shell in a clean checkout. Check the revision and the audit
before connecting a real account. Use a revision with the router fix for
interactive use. See the validation notes below.

```powershell
git rev-parse HEAD
node -v
npm.cmd -v
gh --version
gh auth status --hostname github.com *> $null
if ($LASTEXITCODE) { throw 'Sign in with gh auth login first' }
npm.cmd ci
if ($LASTEXITCODE) { throw 'Install failed' }
npm.cmd audit --omit=dev
if ($LASTEXITCODE) { throw 'Review production advisories before live use' }
npm.cmd run typecheck
if ($LASTEXITCODE) { throw 'Type check failed' }
npm.cmd test
if ($LASTEXITCODE) { throw 'Tests failed' }
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
$env:GH_AUTH_MODE = 'gh-cli'
$env:HOST = '127.0.0.1'
$env:PORT = '18761'
npm.cmd start
```

Open <http://127.0.0.1:18761/>. Stop with Ctrl+C. Restart with
`npm.cmd start` in the same shell. Closing the shell clears the temporary
settings. Keep the same port for browser storage. Gitdeck uses
`%USERPROFILE%\.gitdeck` for local data. Treat that directory and the
browser profile as private. No token export, OAuth app or repository list
is needed.

## Windows validation, 2026-12-28

Fork and upstream main matched at `e02a349a1122fc564bd8cb82b427e0ed0025efc8`.
Node 24.15.0, npm 11.12.1, gh 2.103.3. No root engines constraint.
The README's Node 20+ is too broad. Locked Vite 8.0.9 requires
`^20.19.0 || >=22.12.0`, Vitest 4.1.5 requires
`^20.0.0 || ^22.0.0 || >=24.0.0`. The server build targets Node 22.
Only the listed Windows toolchain was exercised.

| Check | Result | Observation |
| --- | --- | --- |
| Clean main, CLI session, npm ci | PASS | 267 packages installed |
| TypeScript, unit tests, production build | PASS | 247 tests in 36 files. Bundle size warning |
| Production audit on main | FAIL | React Router 7.15.0, high severity. Tracked in Regstar2/gitdeck#2 |
| Main HTTP and gh-cli API | PASS | Loopback HTTP 200. Owned public and private repositories discovered automatically |
| Issues and pull requests | PASS | Both API responses contained records |
| Open milestones | PASS | 8 on Regstar2/aero-tan |
| Releases, traffic and CI | PASS | Regstar2/tg-ws-proxy-android returned 19 releases, a views payload and 100 workflow runs without section errors |
| Received stars | PASS | Nonempty result matching the sum of owned repository star counts |
| Repository cache and refresh | PASS | Same fetchedAt on repeat GET, changed with /api/repos?fresh=1 |
| Main without gh | PASS | Isolated child process without CLI access, authenticated=false and a rendered GitHub screen in Edge |
| Main authenticated browser | NOT RUN | Used the audited router revision for the live browser check |
| Router fix production audit | PASS | Zero findings with React Router 7.18.5 |
| Edge with gh-cli, restart and reload | PASS | Public repository visible before and after restarting Node and reloading the same tab |
| Asset counts | PASS | 46 assets, 106303 downloads across releases. Each release total matched the sum of its asset counters |
| Forced permission denial and rate limiting | NOT RUN | Neither occurred during the sampled requests. No scope changes or quota exhaustion attempted |

The last three successful checks used the existing build in the clean
`fix/router-audit-2` checkout at `b44f7c5efbef7e5e9421b9d23bbae1412fcb94d2`.
Only package metadata and locks differ from main. The browser allowed
local GET requests only. Data checks used the local API. No asset binaries
were downloaded. The restart check confirms rendering, not offline access.

To repeat, inspect /api/repos, /api/issues, /api/prs, /api/received-stars
and /api/ci-health locally. For /api/repo-details use repo=owner/name
and section=milestones, releases, traffic or actions. Check the matching
errors field before treating an empty array as no data. A rate-limit
message indicates throttling. Check permissions separately for other
403 responses. A 404 alone cannot distinguish hidden and missing data.
Do not share response bodies or browser storage.
