## Gitdeck 1.2.2

The footer now credits Regstar as the fork author and links to the fork, the original project and Boosty. The sign-in screen shares these links. Removed the iOS, Discord, contributors and changelog shortcuts from the footer.

### Windows installation

Install Node.js 24, npm 11 and GitHub CLI. Download `gitdeck-1.2.2.zip` and `SHA256SUMS`. Compare `Get-FileHash .\gitdeck-1.2.2.zip -Algorithm SHA256` with the published checksum. Extract to a new directory.

Before upgrading, stop the old server and privately back up `%USERPROFILE%\.gitdeck`. It may contain credentials. To roll back, stop the new server and start the previous copy.

Run in PowerShell from the extracted directory. Use `gh auth login` first if needed.

```powershell
npm.cmd ci --omit=dev
gh auth status
$env:GH_AUTH_MODE = 'gh-cli'
$env:HOST = '127.0.0.1'
$env:PORT = '18761'
npm.cmd start
```

Open http://127.0.0.1:18761/ and refresh the dashboard. Press Ctrl+C to stop the server.
