# Usage

Use `browser <command> <session> [args] [options]`. The session is required
for browser commands, including `open`, `attach`, `close` and `snapshot`.
`default` is an explicit session name, not an implicit fallback. Session names
start with a letter or digit and contain letters, digits, dots, underscores or
hyphens. `-s` / `--session` are rejected; `PLAYWRIGHT_CLI_SESSION` is not used.
Workspace commands (`list`, `close-all`, `kill-all`, `install`, `install-browser`)
take no session. `show [session]` can open the dashboard with or without a selection.

Before navigating, add the site to `allowed_urls` in the configuration file
(see [Navigation allowlist](configuration.md#navigation-allowlist)).

```powershell
browser open default https://example.com
browser snapshot default --inline
browser fill default :email 'user@example.com'
browser click default :submit
browser click default :13
browser snapshot default '#form' --depth=2 --inline
browser find default 'Connexion'
browser snapshot default --format=yaml
browser snapshot default --filename=page.atml
browser close default
```

### Output options at a glance

| Option | Effect | Notes |
|---|---|---|
| *(none)* | Saves the snapshot to `.logs/browser-cli/*.atml` and prints `ok` + the path | `find` prints inline by default |
| `--inline` | Prints the snapshot instead of saving it | Cannot be combined with `--filename`, except for `run-code` |
| `--filename=<file>` | Writes the artifact to this file | For `run-code`, the JavaScript **input** file |
| `--format=atml\|yaml` | Snapshot format | Also applies to automatic snapshots after actions |
| `--diff` | Prints what changed since the previous snapshot | See [Changes only](#changes-only) |
| `--urls` | Shows link destinations (`href`) | `snapshot` and `find`, ATML only |
| `--depth=<n>` | Limits snapshot depth (1-based) | Combine with a target: `snapshot default '#form' --depth=2` |
| `--json` | JSON envelope (upstream response mode) | `run-code`: `{ result, snapshot }` |
| `--raw` | Raw upstream response | Code logs are saved but not linked |
| `--then <command>` | Runs another command afterwards, same session | Stops at the first failure; one final snapshot |
| `--` | Ends option and chain parsing | `browser type default -- --then` types `--then` |
| `--atml-config=<file>` | Snapshot filters from another TOML file | Does not change the navigation allowlist |

Chain commands on one line with `--then`:

```powershell
browser type ff "Buy groceries" --then press Enter
browser click ff :email --then type "user@example.com" --then press Tab
```

Commands run sequentially and stop at the first failure. Specify the session
on the first browser command; commands after `--then` inherit it. To target a
different session, start a separate invocation.
Flags apply only to their own command; output
is printed for each command, with one automatic snapshot after the final
command. Explicit `snapshot` commands still capture their requested state.
Intermediate steps refresh element references without writing snapshot files.
Put `--` before positional arguments to pass a
literal `--then` (for example `browser type default -- --then`); this also ends chain
parsing for the rest of the invocation.

Shell separators such as `;` and `&` are handled by your shell. With `;`, repeat
the executable: `browser type ff "Buy groceries"; browser press ff Enter`.
That PowerShell form runs the second command even if the first fails.

Snapshots are saved as `.atml` files under `.logs/browser-cli/` by default;
successful responses print `ok` followed by the plain file path. ATML files
start with `url:` and `title:` lines, followed by a blank line and the tree.
Errors and useful events remain visible. `--inline` prints the snapshot instead.
For commands that write an artifact, `--filename` selects the output file and
cannot be combined with `--inline`. For `run-code`, it selects the JavaScript
input file and can be combined with `--inline`.
`--format=atml|yaml` also applies to automatic snapshots after actions.
`type` captures the entered value in ATML even without `--submit`.
`find` stays inline unless `--filename` is supplied. `--json` and `--raw`
preserve upstream response modes.

`find 'Sign in'` searches for a case-insensitive literal substring. For a regular
expression, use `find --regex 'Sign (in|up)'`: `--regex` takes a pattern value,
so put the quoted pattern after the option and omit the positional text argument.
`find --regex='Sign (in|up)'` is also supported. Regex matching is case-sensitive
by default; use `find --regex '/sign (in|up)/i'` for case-insensitive matching.
Invalid patterns fail with an error; they never fall back to literal text.

`run-code` executes the supplied function once and captures the resulting page.
By default it saves an automatically named snapshot under `.logs/browser-cli/`;
`--inline` prints that snapshot instead. Its optional return value is also
included in the response. `--raw` keeps the raw result/snapshot response and
`--json` returns a JSON envelope with `result` and `snapshot` (a file reference by
default, snapshot content with `--inline`). The input script is read only.

```powershell
browser run-code default --filename=script.js
browser run-code default --filename=script.js --inline
browser run-code default --filename=first.js --then run-code --filename=second.js --inline --json
```

## Changes only

`--diff` saves the snapshot as usual and prints only what changed since the
previous snapshot of the same page:

```text
> browser check default :gift --diff
ok
.logs/browser-cli/2026-12-30T21h59m25Z_Checkout.atml
### Changes
  main
    :form form
      fieldset
        label
-         :gift input type=checkbox value=on
+         :gift input checked type=checkbox value=on
```

Added lines start with `+`, removed lines with `-`, and unchanged parents are
shown for context. The content of a removed element is counted (`[+3 lines]`)
rather than listed. The first snapshot of a page and extensive changes refer to
the saved file instead. Lines that only shift because a wrapper such as `div`
appears around them are unchanged. In a chain, the changes cover all the steps. Snapshots
of a target (`snapshot default '#form'`) are compared with earlier snapshots of
the same target.

Set `diff = true` under `[atml]` to print changes after every action (navigation,
mouse, keyboard, form and dialog commands), including those that do not save a
snapshot by default, such as `fill`. Nothing is printed when there is no earlier
snapshot to compare with. `snapshot` and commands such as `eval` or `cookie-set`
still need `--diff`. `--no-diff` turns it off for one command. `--diff` applies to saved ATML
snapshots: it cannot be combined with `--inline` or `--format=yaml`.

## Passwords

Values typed into password fields (`type=password`, or `autocomplete` set to
`current-password` or `new-password`) are written as `****` in snapshots and in
the code logs of `fill`, `type`, `press`, `keydown` and `keyup`. The whole text is
masked when the page moves the focus to a password field while it is typed, and also
when the page cannot tell which field received it, for example because it navigated.
`keyup` names a character key only if `keydown` did. Errors never repeat the text passed to
`fill` or `type`. Code that you pass to `eval` or
`run-code` is logged as is: do not put secrets in it.

## References and clicks

A reference identifies an interaction target; it does not guarantee a click can
complete. On keyboard inputs, `[pointer-box=none]` reports that none of the
element's client rectangles has positive width and height at capture time.
Zero-size editor inputs remain
in the snapshot because they can accept keyboard focus. The marker does not
predict focus, hit testing, enabled state or future actionability; its absence
does not guarantee a click either. Offscreen and covered controls can still have
a pointer box, and clicks retain Playwright's scrolling, waiting and retry checks.

Use `browser focus default <target>` to request keyboard focus explicitly. It accepts the
same references and selectors as `click`, supports named sessions and `--then`,
and fails if the target does not receive focus. For example:

```powershell
browser focus editor :editor-input --then type 'Hello' --inline
```

Failed clicks retain the Playwright error and add current DOM observations when
the target still resolves. Stale references fail explicitly. See the
[complex editor guide](../skills/browser/references/complex-editors.md).

## Files

Snapshots, executed JavaScript logs and screenshots use `date_title.ext`
filenames with a UTC timestamp such as `2026-12-10T19h38m01Z` and a sanitized
page title; a clash adds `_1`, `_2`... Artifacts from one
command share a basename. Code is saved as a `.js` file beside the snapshot;
its link is omitted from compact output. Raw and JSON
modes still save code logs but omit their links. Console logs use
`date_title_console.log`. Explicit filenames are preserved.

Sessions, tabs, screenshots, PDF, dashboard, recording and code execution remain
available; see `browser --help` and [the bundled skill](../skills/browser/SKILL.md).
Browser JSON options live in `.config/browser-cli/cli.config.json`, with
`~/.config/browser-cli/cli.config.json` providing global defaults.
Sessions use a separate daemon cache. Ignore `.logs/browser-cli/` in Git.
