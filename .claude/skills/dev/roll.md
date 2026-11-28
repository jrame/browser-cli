# How to roll the Playwright engine

The engine is built from pinned Playwright sources plus the fork's patch.
Three pins must always agree: `package.json` (`playwright`, `playwright-core`,
`@playwright/test`), `upstream.json` (`playwright.version` and
`playwright.commit`) and `package-lock.json`.

## Steps

1. **Pick the target version and its commit.**
   ```bash
   npm info playwright@next version
   npm view playwright-core@<version> gitHead
   ```
   `gitHead` is the Playwright commit the alpha was published from.

2. **Update the pins.**
   - `package.json`: set `playwright`, `playwright-core` and `@playwright/test`
     to `<version>`, then run `npm install` to update `package-lock.json`.
   - `upstream.json`: set `playwright.version` to `<version>` and
     `playwright.commit` to the `gitHead` value.
   - Optionally update `upstream.json` `cli` to the matching
     microsoft/playwright-cli commit (reference only).
   - Check with `npm ls playwright-core`: the build refuses to run when the
     installed `playwright-core` differs from `upstream.json`.

3. **Rebuild the source cache.** `prepare-engine.cjs` refuses an existing
   checkout at another commit, so remove `.upstream/playwright` first, then:
   ```bash
   npm run build
   ```

4. **If the patch does not apply,** apply it with conflicts in
   `.upstream/playwright` (`git apply --3way ../../patches/playwright/0001-browser-atml.patch`),
   resolve them, then regenerate it and rebuild:
   ```bash
   npm run patch:update
   npm run build
   ```

5. **Verify.**
   ```bash
   node browser.js --help
   npm run test:types
   npm test
   node scripts/verify-clean-build.cjs
   ```

6. **Commit on a branch.**
   - Branch: `roll-<version>`
   - Message: `chore(deps): roll Playwright to <version>`
   - Do not add Co-Authored-By.

## Key files

| File | Role |
|---|---|
| `upstream.json` | Pinned Playwright commit and version used to build the engine |
| `package.json` | npm pins; `playwright-core` supplies manifests and assets |
| `patches/playwright/*.patch` | Engine changes applied before compiling |
| `scripts/prepare-engine.cjs` | Fetches sources, applies patches, copies `src/atml`, builds `.artifacts/` |
| `scripts/update-engine-patch.cjs` | Regenerates the patch from `.upstream/playwright` |
