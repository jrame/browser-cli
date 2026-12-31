# Configuration

## ATML configuration

Lookup order: `--atml-config`, `BROWSER_ATML_CONFIG`,
`.config/browser-cli/config.toml` in the working directory, then
`~/.config/browser-cli/config.toml`. Explicit paths must exist.

```toml
[atml]
diff = false
keep_attrs = []
keep_tags = []
remove_selectors = [".cookie-banner"]

[atml.rules.app]
url = "https://example.com/app/**"
keep_attrs = ["data-testid"]
remove_selectors = [".sidebar"]
class_regex = "selected|active"
```

URL queries and fragments are ignored. `*` stays within one path segment;
`**` crosses segments. Rules apply from broadest to most specific: lists merge
with deduplication and `class_regex` takes the most specific value. Ties require
distinct integer priorities. Each iframe uses its own URL. Rules reload on each
snapshot. Filters affect output only. Invalid configurations and selectors fail
explicitly.

`diff = true` prints the [changes](usage.md#changes-only) after each command that
acts on the page, as if `--diff` was passed.

`keep_attrs` still extends the defaults. Extraction matches original DOM names
before shortening `aria-*`; rendering matches the shortened names. For an ARIA
attribute outside the defaults, retain both names, for example
`keep_attrs = ["aria-description", "description"]`. The four range value
attributes above need no configuration on the supported roles; adding their
original `aria-*` names also allows extraction on other elements.

## Navigation allowlist

Page navigation is blocked by default. Allow a site, or one exact page, in the
[configuration file](#atml-configuration):

```toml
[navigation]
allowed_urls = ["https://example.com/app/**", "https://example.org/exact-page"]
```

Edit this list yourself. There is no command for it, and agents are told not to
change it: a list that the agent can extend does not restrict the agent. This is
an instruction, not a lock: an agent that can write files can still edit the
configuration, unless its own permissions prevent it.

Omitting `allowed_urls` (including a missing configuration file or a commented
setting) or using an empty list blocks all pages except `about:blank`.
Patterns require HTTP(S), an
exact host and optional path wildcards, without credentials, queries or fragments.
Scheme, host, default ports and dot segments are normalized before matching.
`https://example.com/app/**` matches `/app/` and everything below it, but not `/app`
nor `/app-admin`; list `https://example.com/app` separately if needed.

Chromium/Chrome enforce the list for links, redirects, popups, iframes and
JavaScript navigation before requests are sent. Subresources and API calls are
unaffected; existing JSON network restrictions still apply. User route mocks
cannot bypass the list. Enforcement requires a local connection with service
workers blocked; unsupported remote or preexisting contexts are rejected.
New sessions block service workers automatically, including with an empty list.

Firefox checks explicit `open` and `goto` commands only. Redirect destinations,
clicked links, popups, iframes and script-driven navigation remain unrestricted.
WebKit rejects the allowlist. This is a page navigation policy, not a network
sandbox for code execution or browser extensions.

The policy loads at session startup; restart with `browser close default` then
`browser open default ...` after edits. Use `BROWSER_ATML_CONFIG` to select another
policy file; `--atml-config` selects snapshot filters only.
