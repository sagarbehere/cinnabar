# 062. The chooser's removed-text rule takes only words a person could see, matched as words

- Status: accepted (by owner, 2026-10-10, in conversation: the proposal in the guidance log's 2026-10-10 entry, as worded there); superseded by ADR 134 (the process is in `docs/process.md`); amended by ADR 205 (the chooser's text route retired)
- Date: 2026-10-10
- Amends: ADR 042 decision 2 (which removed text chooses tests, and how it is matched)

## Context

ADR 042 decision 2 chooses "the tests whose files mention text the change removed or edited", because tests find buttons and fields by their visible names. `textsIn` takes every quoted string of three or more characters with a letter from a changed line, in `.vue` and `.ts` files alike, and `byRemovedText` matches it as a substring of each spec and helper (ADR 058 added helpers).

Seen on 2026-10-10 (R-28 unit 2): the removed code held the string `'set'` (a `Change` action). `tests/e2e/support/fixtures.ts` contains "set" inside `resetOnNavigation`, and every spec loads it, so every spec was chosen. A `.ts` file's quoted strings are mostly code (actions, keys, ids), not text a test looks for; and a substring match finds words inside identifiers.

## Decision

1. **From a `.ts` or `.js` file, a removed string counts only if it looks like words shown to a person:** it has a space, or a capital letter, or is 5 or more characters long. From a `.vue` template, every removed text counts, as before.
2. **Removed text is matched as a whole word** in specs and helpers: not preceded or followed by a letter or digit. "Save view" still matches `name: 'Save view'`; "set" no longer matches `resetOnNavigation`.

### What makes each rule true

- Rule 1: `textsIn(lines, { code })` in `scripts/test-impact/choose.ts`, `code` true for `.ts`/`.js` hunks; tests for a short lowercase code string (left out) and for a capitalised or spaced string (kept).
- Rule 2: `mentions(source, text)` in `choose.ts`, used by `byRemovedText`; tests for a word inside an identifier (no match) and for the word itself (match).

## Where this lives

`scripts/test-impact/choose.ts` (`textsIn`, `mentions`, `byRemovedText`): the "Which tests a change can affect" row of `docs/architecture.md` §1.

## Sync impact

None: test tooling.

## Consequences

- A change that removes a short code string (`'set'`, `'add'`, `'due'` in TypeScript) no longer runs every spec that happens to contain those letters.
- A test that finds an element by a short lowercase label set in TypeScript (not in a template) is chosen by coverage only, not by text. Coverage already chooses the tests that ran the changed line; the text rule is the second route for templates.

## Revisit if

An escape shows a test found by a short label set in code and missed by coverage.
