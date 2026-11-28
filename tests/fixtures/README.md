# ATML fixtures

## Snapshot search

`find-query.html` is a local fixture for `find.browser.spec.ts`. It separates
literal parentheses/pipes/brackets from regex alternation, includes case and
space differences, a test ID and a price with a literal dollar sign and decimal
point. Chromium and Firefox tests exercise valued `--regex` options, slash flags,
file output, generated help and errors without a literal-search fallback.

## Input actionability

`input-actionability.html` reproduces a zero-size focusable textarea inside a
visible editor without loading an editor library. It contrasts ordinary inputs,
display/visibility/type-hidden inputs, disabled controls (including a fieldset),
inert ancestry, an offscreen input and a covered input. The Chromium and Firefox
suite `input-actionability.browser.spec.ts` checks geometry, snapshot markers,
explicit focus and typing, click errors and retries, ref identity, chain/session
behavior and frame/shadow routing. A ref is not a promise of clickability.

## Semantic range values

`range-controls.html` and `range-controls.atml` are hand-authored fixtures for
semantic range values.
`range-values.browser.spec.ts` checks exact default output on Chromium and
Firefox, current values after updates, transitions to/from indeterminate progress,
removed value text, filters and `keep_attrs`/`keep_tags`. Cases include all four
ARIA range roles, text-only values, zero/fractional/negative values, missing
bounds, reversed bounds, out-of-range and malformed values, an explicit role on
native progress, unrelated ARIA attributes and omitted SVG text. No numeric
correction, percentage inference or native-property synthesis is expected.
`render.spec.ts` checks compact attribute formatting and depth limits separately.
