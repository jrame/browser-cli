# Development

To create a light release after building the engine:

```powershell
npm run package:release
npm run verify:release
```

Packaging creates `dist/browser-windows.zip`, `dist/browser-linux.tar.gz` or
`dist/browser-macos.tar.gz` depending on the system, with a separate `.sha256` checksum.
Verification extracts and installs the archive outside the checkout, removes
the extracted files, runs the one-line installer against a local server, then
checks the installed launcher, Chromium/Firefox,
command chaining and TOML filters. Install those browsers before verifying.

The **Release** GitHub Actions workflow runs the full test suites, then
builds and verifies the Windows and Linux archives.
Run it manually to download test artifacts without publishing, or push a
`v<package.json version>` tag to publish the verified archives in GitHub
Releases. `-atml.<n>` versions become the latest release, which the one-line
installers download; other suffixes create prereleases. npm and
GitHub Packages are not used.

macOS is optional, because GitHub does not always have a runner for it. After
publishing, Release starts the separate **macOS** workflow, which runs the tests
and adds its archive to the release. If it finds no runner, start it again:
`gh workflow run macos.yml --repo jrame/browser-cli --ref v<version>`.
On `main`, it tests without publishing.

```powershell
npm test
npm run test:unit
npm run test:browser
npm run test:types
node scripts/verify-clean-build.cjs
```

[upstream.json](../upstream.json) pins the source revisions. Engine changes live in
[patches/playwright](../patches/playwright); the build applies them before compiling.
ATML modules live in [src/atml](../src/atml). After editing engine files under
`.upstream/playwright/`, run `npm run patch:update`, then `npm run build`.
Edit ATML modules directly in `src/atml`. Generated caches are not committed.
The clean-build check uses a temporary checkout under `.build/`.

[Reference fixtures](../tests/fixtures/README.md) verify historical renderer content
and browser extraction. Separate tests cover exact layout, actionable references,
live state, event tracking and navigation rules.

The [benchmark](../benchmark/README.md) compares this fork with the upstream CLI.
