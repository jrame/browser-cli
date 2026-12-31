# How to prepare a release

Releases are GitHub Releases of `jrame/browser-cli` with light Windows
and Linux archives, and a macOS archive when GitHub has a runner to build it.
npm is not used (the package is private).

## Versions

Versions follow `<upstream cli version>-atml.<n>`, for example `0.1.22-atml.2`.
Increment `<n>` for fork changes; reset it to `1` after rolling to a new
upstream CLI version. `-atml.<n>` versions are published as the latest
release, which the one-line installers download; any other suffix (for example
`0.1.22-atml.2-rc.1`) creates a GitHub prerelease.

## Steps

1. **Bump the version** in `package.json`, then run `npm install` to sync
   `package-lock.json`.

2. **Verify locally.** Required: do not push if a step fails.
   ```bash
   npm run build
   npm run test:types
   npm test
   npm run package:release
   npm run verify:release
   ```

3. **Commit and push to `main`.**
   ```bash
   git add package.json package-lock.json
   git commit -m "chore(release): bump version to <version>"
   git push origin main
   ```

4. **Dry run on GitHub.** Start the Release workflow on `main` and wait until
   every job passes. Without a tag, it publishes nothing.
   ```bash
   gh workflow run release.yml --repo jrame/browser-cli --ref main
   ```
   If a job fails, fix it on `main` and start again: no tag has been used.

   macOS is not part of this run and does not block a release. To test it
   before tagging, start the macOS workflow on `main` as well.

5. **Tag and push the tag.** The tag must equal `v` + `package.json` version,
   otherwise the Release workflow fails.
   ```bash
   git tag v<version>
   git push origin v<version>
   ```
   `.github/workflows/release.yml` runs the full CI suites, then builds,
   verifies and publishes `browser-windows.zip`, `browser-linux.tar.gz` and
   their `.sha256` files. It then starts the macOS workflow, which adds
   `browser-macos.tar.gz` if a runner is available.

6. **Check macOS.** If its workflow found no runner, start it again later on the
   same tag. Until the archive is there, say in the release notes that it is
   missing, because `get.sh` fails on macOS. If a test fails, tell the user.
   ```bash
   gh workflow run macos.yml --repo jrame/browser-cli --ref v<version>
   ```

7. **Write release notes** on the GitHub release: user-visible changes since
   the previous `v*-atml.*` tag (`git log --oneline v<previous>..v<version>`),
   grouped as Highlights and Fixes.

## Dry run

The manual run of step 4 also keeps the archives as workflow artifacts, which can
be downloaded and tried before publishing.
