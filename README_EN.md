<div align="center">

<img src="src/assets/app-logo.png" width="88" height="88" alt="" />

# Gitdeck

A local GitHub dashboard with support for GitLab and Forgejo. Track issues, pull requests and milestone deadlines across multiple repositories.

[![Release](https://img.shields.io/github/v/release/Regstar2/gitdeck?display_name=tag&sort=semver&style=for-the-badge&logo=github&label=release)](../../releases)
[![CI](https://img.shields.io/github/actions/workflow/status/Regstar2/gitdeck/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](../../actions/workflows/ci.yml)
[![Platform](https://img.shields.io/badge/platform-Node.js%2024-0A7EA4?style=for-the-badge)](#requirements)
[![License](https://img.shields.io/github/license/Regstar2/gitdeck?style=for-the-badge&label=license)](LICENSE)

[Русский](README.md) · **English**

[Screenshots](#screenshots) · [Quick start](#quick-start) · [Usage](#usage) · [Documentation](#documentation) · [Feedback](../../issues)

</div>

## About

Start with the shared issue list. Select repositories, filter by milestone and open the calendar to see upcoming deadlines. Gitdeck runs on your computer and opens in a browser.

## Project status

This fork of [debba/gitdeck](https://github.com/debba/gitdeck) adds a Russian interface and additional GitHub reports. The instructions below cover the `main` branch.

## Features

- Choose a light, dark or system theme and adjust the text size.
- Open score settings in Repositories to change the weight of each metric.

- Pin repositories and group them by GitHub topic.
- Track issues and pull requests across accounts.
- Build a Kanban board from labels and check milestone deadlines on the calendar.
- Compare views, clones, stars and forks. Export comparisons as CSV.
- Review GitHub Actions runs and release asset downloads.

## Screenshots

Gitdeck 1.2.1 with sample data and the Russian interface. Select an image to open it at full size.

[![Eight repositories in dark mode](docs/overview.png)](docs/overview.png)

| Open issues with labels and milestones | Issue board grouped by label |
| --- | --- |
| [![Open issues with labels and milestones](docs/issues.png)](docs/issues.png) | [![Issue board grouped by label](docs/board.png)](docs/board.png) |
| **Repository score settings** | **Repository overview in light mode** |
| [![Repository score settings](docs/scoring.png)](docs/scoring.png) | [![Repository overview in light mode](docs/overview-light.png)](docs/overview-light.png) |

## Quick start

To skip the build, download [gitdeck-1.2.2.zip](https://github.com/Regstar2/gitdeck/releases/download/v1.2.2/gitdeck-1.2.2.zip) and follow the [Windows instructions in Russian](docs/release-1.2.2.md). You need Node.js 24, npm 11 and GitHub CLI.

### Build from source

Run these commands in PowerShell. Skip `gh auth login` if you are already signed in.

```powershell
git clone https://github.com/Regstar2/gitdeck.git
cd gitdeck
npm.cmd ci
npm.cmd run build
gh auth login --hostname github.com
$env:GH_AUTH_MODE = 'gh-cli'
$env:HOST = '127.0.0.1'
$env:PORT = '18761'
npm.cmd start
```

Open [Gitdeck](http://127.0.0.1:18761/) and select repositories. Press Ctrl+C to stop the server.

## Requirements

This setup uses Git, Node.js 24 with npm 11 and GitHub CLI. It requires no separate OAuth app.

## Usage

### Check deadlines before a release

1. Pin the release repositories in the overview. If they share a GitHub topic, filter the list by that topic.
2. Open the milestone calendar. The grid shows one month. The lists below cover all months and include milestones without a due date. Dates use UTC.
3. Filter issues by milestone. Switch to the label board to see which issues still need review.

### Set up a label board

Enter one exact repository label per column. For example, with `blocked`, `in progress` and `review` in that order, an issue tagged both `blocked` and `review` appears under `blocked`. The first match from the left wins. Matching ignores case.

The board includes all loaded issues that match the filters, even those on other pages. Unmatched issues have their own column. Gitdeck saves the mapping locally, leaves GitHub labels untouched and requires no GitHub Projects access.

### Collect GitHub history

1. In Insights, expand Analytics sync. Select 1–100 repositories for the active GitHub.com account and save. Dashboard filters leave this selection unchanged.
2. Choose Sync now or enable Daily. For daily collection, keep the server running. You can close the browser tab.
3. Open History and select a range within the last 400 days. Ranges up to 31 days use daily rows, up to 120 days use weekly rows and longer ranges use monthly rows.

A blank cell means data is missing. For example, if the computer was asleep during a scheduled run, Gitdeck cannot replay that observation. Check for gaps before comparing periods.

## Configuration

| Variable | Example value | Purpose |
| --- | --- | --- |
| `GH_AUTH_MODE` | `gh-cli` | Use the current GitHub CLI session |
| `HOST` | `127.0.0.1` | Accept connections only from this computer |
| `PORT` | `18761` | Set the local server port |

In a new PowerShell window, set the three quick start variables again and run `npm.cmd start` in the project directory. To sign in through the browser without GitHub CLI, [configure OAuth Device Flow](REFERENCE.md#configure-github).

## Privacy

Gitdeck stores unencrypted summaries and history in `%USERPROFILE%\.gitdeck` on Windows and `~/.gitdeck` on Linux and macOS. Device Flow also stores a token there. Keep this directory out of bug reports.

## Troubleshooting

- **Page unavailable.** Check that `npm.cmd start` is running and the URL matches `PORT`. If the port is busy, choose a free port and restart the server.
- **Missing repository.** Run `gh auth status --hostname github.com`, check the active account and clear dashboard filters.
- **Empty history.** Check the saved sync selection, run Sync now and include today’s UTC date in the range.

## Development

After `npm.cmd ci`, run these commands from the project root.

| Command | Purpose |
| --- | --- |
| `npm.cmd run dev` | Start the API server and Vite for development |
| `npm.cmd run typecheck` | Check TypeScript types |
| `npm.cmd test` | Run the Vitest suite |
| `npm.cmd run build` | Build the server and web interface |

## Documentation

- [ZIP installation and upgrade (Russian)](docs/release-1.2.2.md)
- [Publishing a release](docs/RELEASING.md)

- [Windows setup and verification](WINDOWS.md)
- [Accounts, Docker and analytics](REFERENCE.md)
- [Changelog](CHANGELOG.md)

## Limitations

Reports depend on the provider and account permissions. GitHub CLI authentication requires a network connection.

## License

[MIT](LICENSE)
