# Contributing

`browser` is a fork of [microsoft/playwright-cli](https://github.com/microsoft/playwright-cli).
Report issues and open pull requests in
[jrame/browser-cli](https://github.com/jrame/browser-cli), not upstream.

## Build

Requires Node.js 20 or newer, npm and Git.

```bash
npm ci
npm run build
node .artifacts/playwright-core/cli.js install chromium firefox
```

## Change code

- ATML modules live in `src/atml/`; edit them directly.
- Engine changes live in `patches/playwright/`. Edit the files under
  `.upstream/playwright/`, run `npm run patch:update`, then `npm run build`.

## Test

```bash
npm run test:unit
npm test
npm run test:types
node scripts/verify-clean-build.cjs
```

## Commits

Use semantic messages: `label(scope): description`, with `fix`, `feat`,
`chore`, `docs`, `test` or `devops`.
