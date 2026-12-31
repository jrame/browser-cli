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

## Navigation Allowlist

`[navigation].allowed_urls` exists to restrict the agent, so only the user changes
it. A list that the model can extend by itself protects nothing.

- Never add a `browser allow` command, or any other command, option or
  environment variable that extends the list.
- Never edit `allowed_urls` in a real configuration file (this project's or the
  home one) to get past a blocked site. Tell the user which URL is blocked and in
  which file to add it. Temporary configurations written by the tests are fine.
- Error messages, help and the bundled skill must send the agent to the user, not
  explain how to unblock the site itself.

## ATML Design Decisions

Follow these when changing what snapshots contain or how they are laid out.

ATML is read by language models. A change is good when a model understands the
page as well as before with fewer tokens, not when the file is smaller.

### Measure tokens, not bytes

- Compare formats in tokens, with `benchmark/tokens.py`. Bytes mislead: with the
  tokenizers tested (Qwen 3.5, Gemma 4), an indentation of 2 or 20 spaces is one
  token. Never flatten the page to save indentation.
- What costs tokens is the number of lines, and noise such as generated IDs.
- Compare with YAML both with and without its link URLs. ATML omits URLs by
  default, so only the second comparison has the same content.
- Measure several real pages, not one. Then read the output: a layout bug can
  look like a saving.

### Keep the hierarchy

- Structure carries meaning: which author and date belong to which comment, where
  a paragraph ends. Removing an attribute must not remove the level.
- An unnamed element (`p`, `li`, `div`...) that groups several items next to other
  content is shown by its tag, whether or not it has an ID. This costs 2 to 3 %
  of the tokens.
- Omit only the wrappers that separate nothing: around a single item, or around
  everything that their parent contains.
- Texts displayed side by side, including the inline elements of a flex row, are
  joined without adding a space or a line. Code editors put each token in its own
  element: one line per token, or an invented space, makes code unreadable. An
  author and a date separated only by a CSS gap become `Ann2 days ago`, which is
  accepted.
- Stacked texts (blocks, `<br>`, flex columns) stay on separate lines, and
  preformatted text keeps its line breaks and indentation.

### IDs

- An ID appears only as a reference, `:submit`, never as `id=submit`. Two
  notations for one thing make the reader hesitate about which one to copy.
- Interactive elements have a reference, and so do forms that have an ID, so that
  `snapshot default :login` works. Other elements show no ID, even one that a
  person chose. `keep_attrs = ["id"]` is the way out for users.
- Do not try to recognize generated IDs by their shape: a pattern also removes
  real ones.
- An editor (`contenteditable`) is a single reference; its content has none.

### Text on the line of its element

- An element that contains only text is written on one line:
  `:submit button : Sign in`. This saves about 7 % of the tokens, and the text
  remains attached to its element.
- Mixed content keeps one line per item, so that references stay at the start of
  a line and are easy to find.

## Before Pushing

GitHub Actions confirms a result; it is not where problems are discovered.

- Never push code, tests, scripts or patches before `npm run build`,
  `npm run test:types` and `npm test` pass locally on what is pushed. Changes to
  documentation only are exempt.
- After changing a test, or when one fails only sometimes, repeat it under load
  in both browsers: `npx playwright test <file> --repeat-each=10 --workers=5`.
  CI runners are slower than this computer, so avoid short timeouts.
- Test the content of the commit. If the checkout has changes that you did not
  make, another session may be working in it: do not commit or rebuild over them;
  say so, or test in a separate worktree.
- Push a version tag only after the steps of `.claude/skills/dev/release.md`,
  including the dry run on GitHub. macOS cannot be checked on this computer: its
  workflow is separate and optional, so say when it has not run.
- Report what was not verified before pushing, not after.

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
