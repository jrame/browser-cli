## Project

`browser` is a fork of microsoft/playwright-cli with ATML snapshots. The
repository is https://github.com/jrame/browser-cli; `upstream` is only a
reference remote. Never open pull requests or issues against microsoft/*.

- ATML modules: `src/atml/` (edit directly; copied into the engine at build).
- Engine changes: `patches/playwright/*.patch`. Edit files under
  `.upstream/playwright/`, then `npm run patch:update` and `npm run build`.
- Pinned sources: `upstream.json` (Playwright commit/version) and `package.json`.
- Bundled agent skill: `skills/browser/`.
- Tests: `npm run test:unit` (fast), `npm test` (Chromium + Firefox),
  `npm run test:types`.

## Commit Convention

Semantic commit messages: `label(scope): description`

Labels: `fix`, `feat`, `chore`, `docs`, `test`, `devops`

Common scopes: `atml`, `cli`, `build`, `release`, `ci`, `skills`.

```bash
git checkout -b fix-12
# ... make changes ...
git add <changed-files>
git commit -m "$(cat <<'EOF'
fix(atml): escape line breaks in attribute values

Fixes: https://github.com/jrame/browser-cli/issues/12
EOF
)"
git push -u origin fix-12
gh pr create --repo jrame/browser-cli --base main --head fix-12 \
  --title "fix(atml): escape line breaks in attribute values" \
  --body "$(cat <<'EOF'
## Summary
- <describe the change very! briefly>

Fixes https://github.com/jrame/browser-cli/issues/12
EOF
)"
```

Never add Co-Authored-By agents in commit message.
Branch naming for issue fixes: `fix-<issue-number>`
