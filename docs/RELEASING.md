# Publishing Gitdeck

CI runs on pushes to main and develop, pull requests and manual runs. It uses Node.js 24, npm ci, TypeScript, Vitest and the production build. Docker publication is separate.

1. On a working branch run `npm version X.Y.Z --no-git-tag-version --ignore-scripts` and `node scripts/sync-version.js`. Review both manifests and src/version.ts.
2. Update CHANGELOG.md, docs/release-X.Y.Z.md, installation instructions and both READMEs. Use demo data for screenshots. Test the build locally with GitHub CLI.
3. Merge into main and check CI. In Actions → Release → Run workflow, select main. The version comes from package.json. An existing tag must never be reused.
4. The workflow repeats checks, builds the ZIP, verifies a clean production install and publishes the tag, release notes, ZIP and SHA256SUMS. Check the release URL and checksum. A failed check blocks publication. If publication fails, inspect the run and any draft before retrying.
5. For a regression, document the affected version, recommend the previous archive, and ship a new patch version. Never replace published binaries in place.
