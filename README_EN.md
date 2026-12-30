<div align="center">

# Gitdeck

A local dashboard for repositories, issues and pull requests across GitHub, GitLab and Forgejo.

[![Platform](https://img.shields.io/badge/platform-Node.js-0A7EA4?style=for-the-badge)](#requirements)
[![License](https://img.shields.io/github/license/Regstar2/gitdeck?style=for-the-badge&label=license)](LICENSE)

[Русский](README.md) · **English**

[Quick start](#quick-start) · [Documentation](#documentation) · [Feedback](../../issues)

</div>

## About

Start with the shared issue list. Select repositories, filter by milestone and open the calendar to see upcoming deadlines. Gitdeck runs on your computer and opens in a browser.

## Project status

This fork of [debba/gitdeck](https://github.com/debba/gitdeck) adds a Russian interface and additional GitHub reports. The instructions below cover the `main` branch.

## Features

- Pin repositories and group them by GitHub topic.
- Track issues and pull requests across accounts.
- Build a Kanban board from labels and check milestone deadlines on the calendar.
- Compare views, clones, stars and forks. Export comparisons as CSV.
- Review GitHub Actions runs and release asset downloads.

## Screenshots

![Gitdeck demo](public/demo.gif)

## Quick start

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

## Documentation

- [Windows setup and verification](WINDOWS.md)
- [Accounts, Docker and analytics](REFERENCE.md)
- [Changelog](CHANGELOG.md)

## Limitations

Reports depend on the provider and account permissions. GitHub CLI authentication requires a network connection. Local summaries and history are unencrypted. Keep `%USERPROFILE%\.gitdeck` private.

## License

[MIT](LICENSE)
