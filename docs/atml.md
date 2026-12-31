# ATML snapshots

ATML describes a page with one line per element or text, and two spaces per
level:

```text
:login form
  :email input type=email value=user@example.com
  :submit button : Sign in
  :13 button label="Show password"
  div
    : Forgot your password?
    :15 a : Reset it
```

- `:email` or `:13` at the start of a line is the reference of an interactive
  element. Pass it to commands: `browser click default :submit`.
- ` : ` starts the text of the element, on the same line when the element
  contains nothing else, otherwise on lines of its own.

Interactive elements, and forms that have an ID, use a unique usable HTML ID
(`:submit`, `:login`) or a numeric reference (`:13`). Numeric references retain DOM identity within the active tab
and are never reused for another element. Stale references fail explicitly.
Duplicate IDs, numeric IDs and IDs containing whitespace or quotes use numeric
references. An ID is written only as a reference: other elements do not show
theirs, and `keep_attrs = ["id"]` adds it as `id=value`.
Test IDs stay visible as attributes. Native `e13` / `f2e13` references and
`#id` targets also work.

`: ` (colon followed by a space) starts a text line; `:13` or `:submit`
starts an actionable element. Numeric references and simple named references
can be passed without quotes in Bash, PowerShell and cmd. Quote targets that
contain shell metacharacters. The former `@` reference prefix is no longer supported.

ATML omits the body wrapper, starts at column zero and indents children by two
spaces. An unnamed element
(`p`, `li`, `div`...) is shown by its tag when it groups several items next to
other content, so that paragraphs, list items or the author and date of a comment
stay together:

```text
ul
  li
    div
      : Ann
      : 2 days ago
    p
      : See
      :7 a : this page
```

Texts that the page displays side by side are written on one line, exactly as they
are in the page: `<b>const</b> <i>x</i>` is `const x`, and an author and a date
separated only by a CSS gap are `Ann2 days ago`. Stacked texts have a line each.
Preformatted text (`<pre>` and `white-space: pre*`) keeps its lines and its
indentation:

```text
pre
  : if (ready) {
  :   start();
  : }
```

Wrappers around a single item, or around everything that their parent contains,
are omitted. Keep more tags with `keep_tags`. Hidden content and script/style nodes are omitted;
visible descendants of a `visibility: hidden` element are kept. Snapshots
include live form state, iframe and open shadow-root content. Filled password
fields show `value=****` (a fixed mask); empty ones show a bare `value`.
Closed shadow roots are inaccessible. Event hints cover inline
handlers and tracked element listeners registered after instrumentation; document
and window delegation is not attributed to individual descendants.

Controls without visible text, such as icon buttons, show their accessible name
as `label`. An editor (`contenteditable`) is one target: its paragraphs have no
reference of their own. Link destinations are omitted; show them with `--urls` or `keep_attrs = ["href"]`.

Controls with `role=progressbar`, `meter`, `slider` or `spinbutton` include present
`aria-valuenow`, `aria-valuemin`, `aria-valuemax` and `aria-valuetext` attributes
by default, shortened to `valuenow`, `valuemin`, `valuemax` and `valuetext`:

```text
label=Result role=progressbar valuemax=100 valuemin=0 valuenow=100
:volume role=slider valuemax=10 valuemin=0 valuenow=3 valuetext="Low volume"
```

Attributes keep numeric observations and value text distinct from child text,
follow normal ATML sorting/quoting and remain visible at a depth limit. Each
snapshot reads current DOM attributes; absent values stay absent (including
indeterminate progress), with no inferred percentage, implicit bounds, clamping
or numeric validation. Conflicting or malformed values are reported as supplied.
This exposes explicit ARIA values; it does not synthesize them from native control
properties. SVG content and unrelated ARIA attributes remain omitted by default.
Hidden content and `remove_selectors` still apply.
