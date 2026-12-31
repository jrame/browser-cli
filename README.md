# browser

A browser that coding agents drive from the command line, with page snapshots
that are short enough to read. `browser` is a fork of
[Playwright CLI](https://github.com/microsoft/playwright-cli): same engine and
commands, with a compact snapshot format, changes instead of whole pages, and an
allowlist of sites.

An extract of the same form (list shortened), in the Playwright CLI:

```yaml
- group "Delivery" [ref=e53]:
  - text: Country
  - combobox "Country" [ref=e55]:
    - option "Belgium" [selected]
    - option "Canada"
    - option "France"
  - generic [ref=e56]:
    - checkbox "Gift wrap" [ref=e57]
    - text: Gift wrap
- button "Place order" [ref=e58]
```

and here, where the page's own IDs become the references:

```text
fieldset
  : Delivery
  :17 label for=country : Country
  :country select value=Belgium
    :19 option selected : Belgium
    :20 option : Canada
    :21 option : France
  label
    :gift input type=checkbox value=on
    :  Gift wrap
:submit button type=submit : Place order
```

After an action, `--diff` prints only what changed:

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

| Tokens to read | Playwright CLI | `browser` | `browser --diff` |
|---|---:|---:|---:|
| Add two products to a cart | 26359 | 9328 | 3237 |
| Archive one of 80 orders | 29846 | 14161 | 4978 |
| Fill in and submit a form | 1889 | 959 | 603 |

These figures come from scripted tasks on local pages. The
[benchmark](benchmark/README.md) has the method, the limits and results on public
sites, where snapshots take 35 to 59 % fewer tokens.

## Install

Requires [Node.js](https://nodejs.org) 20 or newer.

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/jrame/browser-cli/main/get.ps1 | iex
```

macOS, Linux and WSL:

```sh
curl -fsSL https://raw.githubusercontent.com/jrame/browser-cli/main/get.sh | sh
```

This installs the latest release with Chromium and Firefox. See
[installation](docs/install.md) for macOS availability, archives, offline use,
custom locations and building from source.

## Start

Sites are blocked until you allow them. Add the ones you want to
`.config/browser-cli/config.toml`, in your project or your home directory:

```toml
[navigation]
allowed_urls = ["https://demo.playwright.dev/**"]
```

Then:

```powershell
browser open default https://demo.playwright.dev/todomvc/ --inline
browser fill default .new-todo 'Buy milk' --submit --diff
browser close default
```

`default` is the name of the session; use several names to drive several
browsers.

To teach your coding agent the commands, install the
[bundled skill](skills/browser/SKILL.md) in your project:

```powershell
browser install --skills
```

## Documentation

- [Usage](docs/usage.md): sessions, output options, chains, changes, passwords
- [ATML snapshots](docs/atml.md): how to read them, and what they contain
- [Configuration](docs/configuration.md): snapshot filters and allowed sites
- [Installation](docs/install.md)
- [Development](docs/development.md) and [contributing](CONTRIBUTING.md)
- [Security](SECURITY.md)

This package is private and performs no npm update checks. See [LICENSE](LICENSE)
and [NOTICE](NOTICE) for licensing and attribution.
