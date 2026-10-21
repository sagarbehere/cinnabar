# 071. Values are written and read the same way everywhere: yes/no, durations, one codec

- Status: accepted (by owner: decisions 1–4 on 2026-10-01, in conversation, as Q1 and Q2 of `docs/reviews/2026-10-01-decisions.md` and R-02/R-03's canonical owners; decision 5, the order of work and the fixture's Urgent property, on 2026-10-11, in conversation)
- Date: 2026-10-11
- Amends: [PROP-15], [PROP-20], [DATA-31], [FILT-16], [FILT-17], [INV-25], [DROP-06], the filter grammar; adds [PROP-21], [FILT-20], [FILT-21], [UI-75]

## Context

A property value is turned into text, and text into a value, in six or more places that disagree (R-02): a yes/no reads "urgent" on its chip, "urgent yes" in the row editor, "true" in the rule editor and `urgent = true` in a filter; typing "yes" works in quick entry but fails in filters and the rule editor; the `.` picker can't set a yes/no at all (bug 2), and the panes show a "yes" as unticked (bug 1). The filter can't read the duration the app shows (`estimate < 1h 30m` fails). Value validation and tag syntax are written in both filter and core (R-03).

## Decision

1. **Yes/no** (Q1): shown as "yes"/"no" wherever it appears as text; the chip shows the property's name when yes, nothing when no ([UI-75]); typed yes/no/true/false in any case accepted everywhere (one reader in `filter`); in filters a yes/no reads like `inbox` (`urgent`, `!urgent`, and `urgent = yes/no/true/false`), written `urgent` / `urgent = no`; "not set" reads as no everywhere (`tasks_v` gives `0`; `no urgent`/`has urgent` rejected; the rule editor offers only "set to" and "clear"); the `.` picker offers Yes, No, Clear; `decodeTaskRow` turns every yes/no column into `true`/`false` (R-10).
2. **Durations** (Q2): filters accept `45m`, `2h`, `1h30m`, `1h 30m`, `1h30` and bare minutes, not words, `min`/`hr`, decimals or days ("estimate needs a duration such as 45m or 1h 30m"); written `45m`, `2h`, `1h 30m` ([UI-13]); one `parseDuration`/`formatDuration` in `filter`, used by the grammar, core and ui ([FILT-20]).
3. **Literal and tag syntax** (R-03): `filter` owns them, since [DATA-38] defines tags by the filter language: `literalProblem(type, value, options)`, `TAG_CHARS`, `tagProblem`, `normalizeTag`; core wraps them to throw `CoreError`.
4. **One value codec in core** (R-02): `parseValue(def, text, …)` and `formatValue(def, value, { style })`, grown from `valueFromText`/`valueToText`; quick entry, the rule editor, the panes, the picker and the chips call it. Select options are found by one `findOption` in `filter`.
5. (a) Built in this order, one unit each: durations; literal and tag syntax; yes/no (with bugs 1 and 2, and R-10's yes/no part); the codec at every entry point; R-07's types. (b) The fixture gets a yes/no property, **Urgent** (`urgent`), set on two tasks, so E2E tests and the stories can show it; the Settings → Properties snapshots change by one row.
6. **Numbers** (Q70, R-130; added 2026-10-21 under the owner's delegation of 2026-10-20): a typed number is the filter grammar's form only, digits with an optional leading minus and decimal part (`12`, `-3`, `2.5`); `.5`, `1.`, `+5`, `1e3` and `0x10` are not numbers. One `parseNumber` in `filter`'s literal syntax, read by the codec; a property test holds it to the grammar ([PROP-20]).

### What makes each rule true

- Decision 2: `parseDuration`, `formatDuration` in `packages/filter/src/durations.ts`, the grammar's duration rule calling it; tested in `packages/filter/src/durations.test.ts` ([FILT-20] table; for n in 0–10 000, `parseDuration(formatDuration(n)) === n`) and `roundtrip.test.ts` ([FILT-05]); [UI-13] in `packages/ui/src/logic/editor.test.ts`.
- Decision 3: `packages/filter/src/literals.ts`; [DATA-38] property test in `packages/filter/src/literals.test.ts` (`tagProblem(t) === null` ⇔ `#t` parses ⇔ it formats back).
- Decision 1: the grammar's bare-word rule for any field, the parser keeping it for yes/no fields only (`grammar.peggy`, `parse.ts`; yes/no words stay text for other fields), `format.ts`, `tasks-view.ts` (`coalesce(…, 0)` for every yes/no), `decodeTaskRow`, `parseYesNo`/`formatYesNo` (`literals.ts`); tests: [FILT-21] and the counterexample in `packages/filter/src/parse.test.ts`, the SQL/evaluator property test in `compile.test.ts` (its stand-in coalesces like `tasks_v`), [INV-25] in `invert.test.ts`, [DATA-31] in `packages/core/src/tasks-view.test.ts`, [PROP-15] in `properties.test.ts`, [UI-75] in `packages/ui/src/logic/format.test.ts`, the rule editor in `editor.test.ts`, and `tests/e2e/yes-no.spec.ts` (the pane and the picker, bugs 1 and 2).
- Decision 4: `parseValue`/`formatValue` in `packages/core/src/values.ts`, tested per type (`parse(format(v)) === v`) and per entry point.

## Where this lives

`docs/architecture.md` §1: "A value shown as text, and text read as a value" (core values codec), "Durations" (`packages/filter`), "Literal and tag syntax" (`packages/filter`), "Turning a `tasks_v` row into values" (yes/no part).

## Sync impact

None: stored values don't change (yes/no stays JSON `true`/`false`, durations minutes); only reading, showing and filtering do. Stored filters are JSON trees and keep working.

## Consequences

- What the app shows can be typed back, in every place.
- Filter text the app writes changes (`urgent` for `urgent = true`, `1h 30m` for `1h30m`); stored filters don't.

## Revisit if

Filters need words for durations (they'd need the grammar to grow), or a yes/no needs a third state shown as such.
